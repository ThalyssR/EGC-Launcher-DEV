using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;
internal static class Bootstrap {
  const string Edition="DEV";
  static void CleanDir(string dir){
    if(!Directory.Exists(dir))return;
    try{
      foreach(var f in Directory.GetFiles(dir,"*",SearchOption.AllDirectories))
        try{File.SetAttributes(f,FileAttributes.Normal);}catch{}
      Directory.Delete(dir,true);
    }catch{}
  }
  [STAThread] static void Main(string[] args){
    try {
      string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"EGCLauncher-Binaries",Edition);
      string data=Environment.GetEnvironmentVariable("EGC_DATA");
      if(!String.IsNullOrEmpty(data))root=Path.Combine(Path.GetFullPath(data),"Binaries",Edition);
      Directory.CreateDirectory(root);
      using(Stream payload=Assembly.GetExecutingAssembly().GetManifestResourceStream("EGCPayload")){
        if(payload==null)throw new InvalidDataException("Pacote interno ausente.");
        string id; using(var sha=SHA256.Create())id=BitConverter.ToString(sha.ComputeHash(payload)).Replace("-","").ToLowerInvariant();
        payload.Position=0; string final=Path.Combine(root,id), marker=Path.Combine(final,".ready");
        using(var gate=new Mutex(false,"Local\\EGC-Bootstrap-"+Edition+"-"+id)){
          bool owned=false; try {
            try {owned=gate.WaitOne(TimeSpan.FromMinutes(3));}catch(AbandonedMutexException){owned=true;}
            if(!owned)throw new IOException("Outra instalação está em andamento.");
            if(!File.Exists(marker)||!File.Exists(Path.Combine(final,"python","pythonw.exe"))||!File.Exists(Path.Combine(final,"launcher.pyw"))||!File.Exists(Path.Combine(final,"native","EGC Launcher.exe"))){
              string temp=Path.Combine(root,"stage-"+Guid.NewGuid().ToString("N")); Directory.CreateDirectory(temp);
              try {
                string prefix=Path.GetFullPath(temp)+Path.DirectorySeparatorChar;
                using(var z=new ZipArchive(payload,ZipArchiveMode.Read,true)){
                  foreach(var e in z.Entries){string path=Path.GetFullPath(Path.Combine(temp,e.FullName));
                    if(!path.StartsWith(prefix,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException("Caminho inválido no pacote.");
                    if(String.IsNullOrEmpty(e.Name)){Directory.CreateDirectory(path);continue;}
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    using(var src=e.Open())using(var dst=new FileStream(path,FileMode.CreateNew))src.CopyTo(dst);
                  }
                }
                File.WriteAllText(Path.Combine(temp,".ready"),id);
                for(int i=0;i<15;i++){
                  try{
                    if(Directory.Exists(final))CleanDir(final);
                    Directory.Move(temp,final);
                    break;
                  }catch{
                    if(i==14)throw;
                    Thread.Sleep(400);
                  }
                }
              }finally{CleanDir(temp);}
            }
          }finally{if(owned)gate.ReleaseMutex();}
        }
        var run=new ProcessStartInfo(Path.Combine(final,"python","pythonw.exe"),"\""+Path.Combine(final,"launcher.pyw")+"\""+(Array.IndexOf(args,"--startup")>=0?" --startup":""));
        string installFile=Path.Combine(root,"installation.id");
        using(var gate=new Mutex(false,"Local\\EGC-InstallId-"+Edition)){
          bool owned=false; try{try{owned=gate.WaitOne(15000);}catch(AbandonedMutexException){owned=true;}
            if(!owned)throw new IOException("Instalação ocupada.");
            if(!File.Exists(installFile))File.WriteAllText(installFile,Guid.NewGuid().ToString("N"));
            run.EnvironmentVariables["EGC_INSTALL_ID"]=File.ReadAllText(installFile).Trim();
          }finally{if(owned)gate.ReleaseMutex();}
        }
        run.WorkingDirectory=final;run.UseShellExecute=false; Process.Start(run);
      }
    }catch(Exception e){MessageBox.Show(e.Message,"EGC Launcher",MessageBoxButtons.OK,MessageBoxIcon.Error);}
  }
}
