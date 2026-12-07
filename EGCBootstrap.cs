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
  [STAThread] static void Main(string[] args){
    try {
      string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"EGCLauncher-Binaries",Edition);
      Directory.CreateDirectory(root);
      using(Stream payload=Assembly.GetExecutingAssembly().GetManifestResourceStream("EGCPayload")){
        if(payload==null)throw new InvalidDataException("Pacote interno ausente.");
        string id; using(var sha=SHA256.Create())id=BitConverter.ToString(sha.ComputeHash(payload)).Replace("-","").ToLowerInvariant();
        payload.Position=0; string final=Path.Combine(root,id), marker=Path.Combine(final,".ready");
        using(var gate=new Mutex(false,"Local\\EGC-Bootstrap-"+Edition+"-"+id)){
          bool owned=false; try {
            try {owned=gate.WaitOne(TimeSpan.FromMinutes(3));}catch(AbandonedMutexException){owned=true;}
            if(!owned)throw new IOException("Outra instalação está em andamento.");
            if(!File.Exists(marker)||!File.Exists(Path.Combine(final,"python","pythonw.exe"))||!File.Exists(Path.Combine(final,"python","python312.dll"))||!File.Exists(Path.Combine(final,"python","Lib","site-packages","minecraft_launcher_lib","__init__.py"))||!File.Exists(Path.Combine(final,"native","Microsoft.Web.WebView2.Core.dll"))||!File.Exists(Path.Combine(final,"native","Microsoft.Web.WebView2.WinForms.dll"))||!File.Exists(Path.Combine(final,"native","WebView2Loader.dll"))||!File.Exists(Path.Combine(final,"launcher.pyw"))||!File.Exists(Path.Combine(final,"native","EGC Launcher.exe"))){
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
                if(Directory.Exists(final))Directory.Delete(final,true);
                Directory.Move(temp,final);
              }finally{if(Directory.Exists(temp))Directory.Delete(temp,true);}
            }
          }finally{if(owned)gate.ReleaseMutex();}
        }
        var run=new ProcessStartInfo(Path.Combine(final,"python","pythonw.exe"),"\""+Path.Combine(final,"launcher.pyw")+"\""+(Array.IndexOf(args,"--startup")>=0?" --startup":""));
        run.WorkingDirectory=final;run.UseShellExecute=false; Process.Start(run);
      }
    }catch(Exception e){MessageBox.Show(e.Message,"EGC Launcher",MessageBoxButtons.OK,MessageBoxIcon.Error);}
  }
}
