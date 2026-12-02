"""Independent test implementation, not independent personnel or accreditation."""
import gzip, importlib.util, json, shutil, sqlite3, subprocess, sys, tempfile, zipfile, xml.etree.ElementTree as ET
from pathlib import Path
from sovereign import ROOT,sha

def require(x,msg):
 if not x: raise ValueError(msg)
def report(out,checks):
 (out/'audit.json').write_text(json.dumps({'checks':checks,'status':'passed','reviewer':'separate automated verifier; human independence unverified'},indent=2))
def audit_app(out,deps,inp):
 p=deps['app']/'app.py';sys.dont_write_bytecode=True;spec=importlib.util.spec_from_file_location('ea_pilot_app',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
 with tempfile.TemporaryDirectory() as t:
  path=Path(t)/'db'; a=m.Inventory(path);a.add('Camera',2);a.add("x'); DROP TABLE assets;--",1)
  for name,q in [('',1),('bad',-1),('bad',True)]:
   try: a.add(name,q)
   except ValueError: pass
   else: raise ValueError('Invalid input accepted')
  try: a.add('Camera',9)
  except sqlite3.IntegrityError: pass
  else: raise ValueError('Duplicate accepted')
  a.close();a=m.Inventory(path);require(len(a.list())==2 and a.list()[0][2]==2,'Persistence or SQL injection test failed');a.close()
 report(out,['SQLite persistence across reopen','parameterized SQL injection payload treated as text','negative and boolean quantity rejection','empty label rejection','duplicate rejection'])

def audit_wp(out,deps,inp):
 from pilot_ops import cmd
 p=deps['wordpress'];checks=[];php=shutil.which('php');require(php,'PHP absent')
 with tempfile.TemporaryDirectory() as t:
  t=Path(t)
  for zpath,mandatory in [(p/'ea-pilot-theme.zip',{'style.css','index.php','functions.php'}),(p/'ea-pilot-plugin.zip',{'ea-pilot-plugin.php'})]:
   with zipfile.ZipFile(zpath) as z:
    require(z.testzip() is None,'ZIP CRC error');names=z.namelist();require(len(names)==len(set(names)) and all(not Path(n).is_absolute() and '..' not in Path(n).parts for n in names),'unsafe zip paths');require(mandatory<={Path(n).name for n in names},'missing required file');z.extractall(t)
  for f in sorted(t.rglob('*.php')): checks.append(cmd([php,'-l',f]).strip())
  checks.append(cmd([php,ROOT/'pilots'/'wordpress-test.php',t/'ea-pilot-plugin'/'ea-pilot-plugin.php']).strip());require('Theme Name:' in (t/'ea-pilot-theme'/'style.css').read_text(),'Missing theme header')
 report(out,['ZIP structure and CRC','theme header',*checks,'No live WordPress installation tested'])

def audit_media(out,deps,inp):
 from pilot_ops import cmd
 p=deps['media'];svg=ET.parse(p/'brand.svg').getroot();require(svg.attrib['width']=='1280' and svg.attrib['height']=='720','SVG dimensions')
 ff=shutil.which('ffprobe');require(ff,'ffprobe absent');info=json.loads(cmd([ff,'-v','error','-show_streams','-show_format','-of','json',p/'brand.mp4']));v=next(s for s in info['streams'] if s['codec_type']=='video');a=next(s for s in info['streams'] if s['codec_type']=='audio');require((v['width'],v['height'],v['codec_name'],a['codec_name'])==(1280,720,'h264','aac'),'Codec or dimensions mismatch');require(1.9<=float(info['format']['duration'])<=2.2,'Duration mismatch');cmd([shutil.which('ffmpeg'),'-v','error','-xerror','-i',p/'brand.mp4','-f','null','-']);(out/'ffprobe.json').write_text(json.dumps(info,indent=2));report(out,['SVG dimensions','MP4 1280x720 H.264/AAC','duration 2 seconds','full decode without reported errors'])

def audit_assets(out,deps,inp):
 src=deps['intake']/'original.txt';g=deps['gallery'];data=json.loads((g/'gallery.json').read_text());require(sha(src)==sha(ROOT/'pilots'/'asset-input.txt')==sha(g/'original.txt')==data['original_sha256'],'Original changed');require(gzip.decompress((g/'optimized.gz').read_bytes())==src.read_bytes(),'Derivative mismatch');require(sha(g/'optimized.gz')==sha(deps['optimize']/'optimized.gz')==data['derivative_sha256'],'Hash mismatch');require(data['approval']=='pending-human' and data['visible_in_public_gallery'] is False,'Unapproved publication');report(out,['original unchanged','lossless derivative verified','source/derivative lineage verified','approval gate remains pending'])
