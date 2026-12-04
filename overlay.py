"""Sobreposição externa no Windows, recebendo somente os nomes da party."""
import json
import queue
import sys
import threading
import tkinter as tk

def main():
    root=tk.Tk()
    root.overrideredirect(True)
    root.attributes("-topmost",True)
    root.configure(bg="#141819")
    root.geometry("+16+32")
    root.withdraw()
    if sys.platform=="win32":
        import ctypes
        root.update_idletasks()
        user32=ctypes.windll.user32
        hwnd=user32.GetParent(root.winfo_id()) or root.winfo_id()
        flags=user32.GetWindowLongW(hwnd,-20)
        user32.SetWindowLongW(hwnd,-20,flags|0x20|0x80|0x08000000)
    messages=queue.Queue()
    def reader():
        for line in sys.stdin:
            try: messages.put(json.loads(line))
            except ValueError: pass
        messages.put(None)
    threading.Thread(target=reader,daemon=True).start()
    def tick():
        while not messages.empty():
            value=messages.get()
            if value is None: root.destroy(); return
            for child in root.winfo_children(): child.destroy()
            for member in value[:8]:
                color="#83ef73" if member.get("talk") else "#454b50"
                tk.Label(root,text="  "+str(member["name"])[:16]+"  ",fg="white",bg="#191c20",highlightthickness=2,highlightbackground=color,font=("Segoe UI",10,"bold")).pack(fill="x",padx=3,pady=2)
            if value: root.deiconify()
            else: root.withdraw()
        root.after(100,tick)
    root.after(50,tick)
    root.mainloop()
if __name__=="__main__": main()

