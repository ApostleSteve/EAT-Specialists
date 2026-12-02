"""Local asset inventory service, standard library only. No network listener."""
import sqlite3
class Inventory:
 def __init__(self,path):
  self.db=sqlite3.connect(path);self.db.execute('CREATE TABLE IF NOT EXISTS assets (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, quantity INTEGER NOT NULL CHECK(quantity>=0))')
 def add(self,name,quantity):
  if not isinstance(name,str) or not name.strip() or len(name)>200 or type(quantity) is not int or quantity<0: raise ValueError('Invalid asset')
  with self.db: return self.db.execute('INSERT INTO assets(name,quantity) VALUES (?,?)',(name.strip(),quantity)).lastrowid
 def list(self): return self.db.execute('SELECT id,name,quantity FROM assets ORDER BY id').fetchall()
 def close(self): self.db.close()
