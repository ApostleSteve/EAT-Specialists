#!/usr/bin/env python3
"""Install workspace-scoped master skill with a self-contained runtime; keep old skill backup."""
import argparse, json, shutil, tempfile, uuid
from pathlib import Path
ROOT=Path(__file__).resolve().parent
VERSION=json.loads((ROOT/'registry.json').read_text(encoding='utf-8'))['version']

def install(workspace,upgrade=False,legacy=False):
 w=Path(workspace).resolve(strict=True)
 if w.is_relative_to(ROOT): raise ValueError('Choose a workspace outside the extracted package')
 if not w.is_dir(): raise ValueError('Workspace must be a directory')
 canonical=w/'.agents'/'skills'/'embas';old=w/'.agent'/'skills'/'embas'
 if canonical.exists() and old.exists(): raise ValueError('Two EMBAS master skills found; resolve duplicate manually')
 target=old if legacy or old.exists() else canonical
 if legacy and canonical.exists(): raise ValueError('Existing canonical skill would duplicate legacy skill')
 if ROOT.is_relative_to(target): raise ValueError('Extract package outside the existing skill folder')
 for part in (target.parent.parent,target.parent,target):
  if part.is_symlink(): raise ValueError('Refusing symlink installation path')
 if target.exists() and not upgrade: raise ValueError('Existing EMBAS found; use --upgrade to back up and replace')
 target.parent.mkdir(parents=True,exist_ok=True); staging=Path(tempfile.mkdtemp(prefix='embas-stage-',dir=target.parent));backup=None
 try:
  (staging/'SKILL.md').write_text(f'''---\nname: embas\ndescription: EMBAS {VERSION} engineering workflow for /embas, $embas, /atlas or $atlas.\n---\n# EMBAS {VERSION}\nRead `bundle/skills/embas/SKILL.md`, then use the registry, training and facility files under `bundle/`. Use `python bundle/sovereign.py status` relative to this skill folder (or the resolved absolute path). For a task, preserve the brief and run TaskFusion, select specialists, build and audit actual outputs. If available and approved, use Antigravity native dynamic workflows for actual subagents; do not claim parallel agents ran without logs. Do not run fixed pilot fixtures in place of the user's requested project. Follow existing workspace permissions, protect active builds and require human release approval.\n''')
  shutil.copytree(ROOT,staging/'bundle',ignore=shutil.ignore_patterns('__pycache__','*.pyc','.embas-state','evidence','historical','releases','.git'))
  if target.exists():
   bdir=w/'.embas-backups';
   if bdir.is_symlink(): raise ValueError('Refusing symlink backup path')
   bdir.mkdir(exist_ok=True);backup=bdir/('embas-'+uuid.uuid4().hex);target.rename(backup)
  try: staging.rename(target)
  except OSError:
   if backup: backup.rename(target)
   raise
  return {'installed':str(target),'backup':str(backup) if backup else None,'trigger':'/embas','version':VERSION,'note':'Reload skills or open a new conversation. Existing sibling skills not modified.'}
 finally:
  if staging.exists(): shutil.rmtree(staging)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--workspace',required=True);p.add_argument('--upgrade',action='store_true');p.add_argument('--legacy',action='store_true');a=p.parse_args();print(json.dumps(install(a.workspace,a.upgrade,a.legacy),indent=2))
