param([string]$SessionDir,[string]$IconFile,[string]$ReadyFile)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class EGCTrayWindow {
 public delegate bool EnumProc(IntPtr h, IntPtr l);
 [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h,StringBuilder b,int len);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 public static IntPtr Find(uint process) {
  IntPtr result=IntPtr.Zero;
  EnumWindows(delegate(IntPtr h,IntPtr l) {
   uint pid; GetWindowThreadProcessId(h,out pid);
   if(pid!=process) return true;
   var b=new StringBuilder(512); GetWindowText(h,b,b.Capacity);
   if(b.ToString().StartsWith("EGC Launcher",StringComparison.Ordinal)) {result=h;return false;}
   return true;
  },IntPtr.Zero);
  return result;
 }
}
'@
# Same mutex as native 0.1.6/0.1.7 window: SHA256 of uppercase full session path.
# This coordinator owns the icon; the existing WebView2 shells retain their windows.
$sha=[Security.Cryptography.SHA256]::Create()
try {$hash=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes([IO.Path]::GetFullPath($SessionDir).ToUpperInvariant())))}finally{$sha.Dispose()}
$mutex=[Threading.Mutex]::new($false,('Local\EGC.Tray.'+$hash))
$ready=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::ManualReset,('Local\EGC.Tray.Ready.'+$hash))
$owns=$false
try {try {$owns=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$owns=$true}
 if(-not $owns){if($ready.WaitOne(6000)){[IO.File]::WriteAllText($ReadyFile,'ready')};return}
 [void]$ready.Reset()
 $script:pending=@{}; $script:last=0; $script:emptySince=$null; $script:closing=@{}
 function Sessions {
  foreach($n in 1,2){
   $path=Join-Path $SessionDir "$n.json"
   try {
    if(-not (Test-Path $path)){continue}
    $s=Get-Content $path -Raw -Encoding UTF8 | ConvertFrom-Json
    if(-not $s.pid -or -not (Get-Process -Id ([int]$s.pid) -ErrorAction SilentlyContinue)){continue}
    if($script:closing[$n] -eq [int]$s.pid){continue}
    $s | Add-Member -NotePropertyName slot -NotePropertyValue $n -Force
    $s
   }catch{}
  }
 }
 function Send-EGC($s,[string]$action){
  # Recheck owner before writing a command: slots may have been reused.
  $current=@(Sessions | Where-Object {$_.slot -eq $s.slot -and $_.pid -eq $s.pid})
  if(-not $current.Count){return $false}
  $suffix=if($action -eq 'quit'){'quit'}else{'command'}
  $path=Join-Path $SessionDir "$($s.slot).$suffix.json"
  $tmp="$path.$([Guid]::NewGuid().ToString('N')).tmp"
  try {
   [IO.File]::WriteAllText($tmp,(@{action=$action;pid=[int]$s.pid}|ConvertTo-Json -Compress))
   if([IO.File]::Exists($path)){[IO.File]::Replace($tmp,$path,$null)}else{[IO.File]::Move($tmp,$path)}
   return $true
  }catch{return $false}finally{if([IO.File]::Exists($tmp)){[IO.File]::Delete($tmp)}}
 }
 function Open-EGC($s){
  if(Send-EGC $s 'show'){
   $script:last=[int]$s.slot
   $script:pending[[int]$s.slot]=@{pid=[int]$s.pid;until=[DateTime]::UtcNow.AddSeconds(2)}
  }
 }
 function Quit-EGC($s){if(Send-EGC $s 'quit'){$script:closing[[int]$s.slot]=[int]$s.pid;$script:pending.Remove([int]$s.slot)}}
 function Hidden-EGC($s){
  $n=[int]$s.slot
  if(-not $s.shellPid){return $false}
  $h=[EGCTrayWindow]::Find([uint32]$s.shellPid)
  if($h -eq [IntPtr]::Zero){return $false}
  $hidden=(-not [EGCTrayWindow]::IsWindowVisible($h)) -or [EGCTrayWindow]::IsIconic($h)
  $p=$script:pending[$n]
  if($p){
   if($p.pid -ne [int]$s.pid -or $p.until -lt [DateTime]::UtcNow -or -not $hidden){$script:pending.Remove($n)}
   else{return $false}
  }
  return $hidden
 }
 $icon=New-Object Windows.Forms.NotifyIcon
 $icon.Icon=[Drawing.SystemIcons]::Application
 if(Test-Path $IconFile){try{$icon.Icon=[Drawing.Icon]::ExtractAssociatedIcon($IconFile)}catch{}}
 $icon.Text='EGC Launcher DEV';$icon.Visible=$true
 $menu=New-Object Windows.Forms.ContextMenuStrip
 $menu.add_Opening({
  $menu.Items.Clear();$all=@(Sessions)
  if($all.Count -eq 1){
   $open=$menu.Items.Add('Abrir EGC Launcher');$open.Tag=$all[0];$open.add_Click({param($sender,$e) Open-EGC $sender.Tag})
   $exit=$menu.Items.Add('Sair');$exit.Tag=$all[0];$exit.add_Click({param($sender,$e) Quit-EGC $sender.Tag})
  }elseif($all.Count -gt 1){
   $open=$menu.Items.Add('Abrir EGC Launcher');$exit=$menu.Items.Add('Sair')
   foreach($s in $all){
    $name="$($s.name) (Launcher $($s.slot))"
    $o=$open.DropDownItems.Add($name);$o.Tag=$s;$o.add_Click({param($sender,$e) Open-EGC $sender.Tag})
    $q=$exit.DropDownItems.Add($name);$q.Tag=$s;$q.add_Click({param($sender,$e) Quit-EGC $sender.Tag})
   }
  }
 })

 $icon.add_MouseClick({param($sender,$e)
  if($e.Button -eq [Windows.Forms.MouseButtons]::Right){$menu.Show([Windows.Forms.Cursor]::Position);return}
  if($e.Button -ne [Windows.Forms.MouseButtons]::Left){return}
  $all=@(Sessions | Where-Object {$_.shellPid})
  if(-not $all.Count){return}
  $hidden=@($all | Where-Object {Hidden-EGC $_})
  if($hidden.Count){Open-EGC $hidden[0];return}
  # All windows already visible: cycle focus, never create a session.
  $next=@($all | Where-Object {$_.slot -gt $script:last})
  if($next.Count){Open-EGC $next[0]}else{Open-EGC $all[0]}
 })
 $timer=New-Object Windows.Forms.Timer;$timer.Interval=400
 $timer.add_Tick({
  $all=@(Sessions)
  if($all.Count){$script:emptySince=$null}
  elseif($null -eq $script:emptySince){$script:emptySince=[DateTime]::UtcNow}
  elseif(([DateTime]::UtcNow-$script:emptySince).TotalSeconds -ge 3){[Windows.Forms.Application]::Exit()}
 })
 $timer.Start();[void]$ready.Set();[IO.File]::WriteAllText($ReadyFile,'ready')
 try{[Windows.Forms.Application]::Run()}finally{$icon.Visible=$false;$icon.Dispose();$timer.Dispose();$menu.Dispose()}
}finally{if($owns){[void]$ready.Reset();$mutex.ReleaseMutex()};$ready.Dispose();$mutex.Dispose()}
