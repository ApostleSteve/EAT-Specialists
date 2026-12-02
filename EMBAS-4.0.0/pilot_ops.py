"""Allowlisted local pilot operations. External tools are fixed commands, no shell."""
import json, shutil, subprocess, sys, zipfile, hashlib, gzip
from pathlib import Path
from sovereign import ROOT, filemap, sha
P=ROOT/'pilots'
def cmd(args,timeout=45):
 try: p=subprocess.run([str(x) for x in args],capture_output=True,text=True,timeout=timeout,check=True)
 except subprocess.TimeoutExpired as e: raise TimeoutError('Tool timed out') from e
 return p.stdout+p.stderr

def tool_versions():
 r={'python':sys.version.split()[0]}
 for t,args in [('php',['-v']),('ffmpeg',['-version']),('ffprobe',['-version'])]:
  p=shutil.which(t);r[t]=cmd([p,*args]).splitlines()[0] if p else None
 return r

def app(out,deps,inp):
 shutil.copy2(P/'app.py',out/'app.py');(out/'README.txt').write_text('Local SQLite asset inventory library; no HTTP service or production claims.\n')

def wp(out,deps,inp):
 for p in (P/'wordpress').iterdir():
  with zipfile.ZipFile(out/(p.name+'.zip'),'w',zipfile.ZIP_DEFLATED) as z:
   for f in sorted(p.rglob('*')):
    if f.is_file(): z.write(f,p.name+'/'+f.relative_to(p).as_posix())

def media(out,deps,inp):
 shutil.copy2(P/'brand.svg',out/'brand.svg');ff=shutil.which('ffmpeg')
 if not ff: raise RuntimeError('ffmpeg required')
 cmd([ff,'-v','error','-y','-loop','1','-i',out/'brand.svg','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','2','-c:v','libx264','-pix_fmt','yuv420p','-r','24','-c:a','aac','-shortest',out/'brand.mp4'])

def intake(out,deps,inp):
 shutil.copy2(P/'asset-input.txt',out/'original.txt');(out/'intake.json').write_text(json.dumps({'sha256':sha(out/'original.txt')}))

def optimize(out,deps,inp):
 source=deps['intake']/'original.txt';(out/'optimized.gz').write_bytes(gzip.compress(source.read_bytes(),mtime=0));(out/'lineage.json').write_text(json.dumps({'original_sha256':sha(source),'derivative_sha256':sha(out/'optimized.gz')}))

def gallery(out,deps,inp):
 original=deps['intake']/'original.txt';derived=deps['optimize']/'optimized.gz';shutil.copy2(original,out/'original.txt');shutil.copy2(derived,out/'optimized.gz');(out/'gallery.json').write_text(json.dumps({'original_sha256':sha(original),'derivative_sha256':sha(derived),'approval':'pending-human','visible_in_public_gallery':False}))

# Audit code lives separately and never writes delivery paths.
from pilot_audit import audit_app,audit_wp,audit_media,audit_assets

def entry(fn,audit=False): return {'fn':fn,'audit':audit,'cache':not audit,'retry':not audit}
OPS={k:entry(v) for k,v in {'app':app,'wp':wp,'media':media,'intake':intake,'optimize':optimize,'gallery':gallery}.items()}
OPS.update({k:entry(v,True) for k,v in {'audit-app':audit_app,'audit-wp':audit_wp,'audit-media':audit_media,'audit-assets':audit_assets}.items()})
PILOT={n:{'op':op,'deps':deps,'department':d} for n,op,deps,d in [ ('app','app',[],'D03'),('wordpress','wp',[],'D30'),('media','media',[],'D42'),('intake','intake',[],'D46'),('optimize','optimize',['intake'],'D24'),('gallery','gallery',['intake','optimize'],'D31'),('app-audit','audit-app',['app'],'D62'),('wp-audit','audit-wp',['wordpress'],'D56'),('media-audit','audit-media',['media'],'D69'),('asset-audit','audit-assets',['intake','optimize','gallery'],'D61')]}
