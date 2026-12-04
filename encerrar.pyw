"""Saída de recuperação para sessões EGC 0.1.5 ou mais recentes."""
from tkinter import Tk, messagebox
from common import DATA, save
from multi import Sessions

def main():
    window = Tk()
    window.withdraw()
    window.attributes("-topmost", True)
    sessions = Sessions(DATA)
    active = [s for s in sessions.active() if s.get("pid")]
    if not active:
        messagebox.showinfo("EGC Launcher", "Nenhuma sessão do EGC Launcher está aberta.", parent=window)
    else:
        names = ", ".join(s.get("name") or "Sem conta" for s in active)
        if messagebox.askyesno("Encerrar EGC Launcher", f"Encerrar as sessões de {names}? Isso também fecha o Minecraft iniciado por elas.",parent=window):
            with sessions.transaction():
                current = {(s["slot"], s.get("pid")) for s in sessions.active()}
                for s in active:
                    if (s["slot"], s["pid"]) in current:
                        save(sessions.root / f'{s["slot"]}.quit.json', {"action":"quit","pid":s["pid"]})
    window.destroy()

if __name__ == "__main__": main()

