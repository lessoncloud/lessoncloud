#!/usr/bin/env python3
"""Regenerate the pinned user-supplied studio engine; fails if upstream patch anchors change."""
from pathlib import Path
import hashlib,json,sys
source=Path(sys.argv[1] if len(sys.argv)>1 else '/Users/aditya/Downloads/Teach-with-3D-Studio'); target=Path('apps/web/public/annotation-studio')
s=(source/'app.js').read_text()
def replace(old,new):
 global s
 assert s.count(old)==1,(old[:80],s.count(old))
 s=s.replace(old,new)
replace('async function gg(t,e,n){let i=await _ye();', 'async function gg(t,e,n){if(window.__damStudio)return window.__damStudio.storage(t,e,n);let i=await _ye();')
replace('window.__studio={db:CN,io:SV,rt:YV};','window.__studio={db:CN,io:SV,rt:YV,store:_t,convertModel:Ere,subscribeQuiz:DV,snapshot:()=>{let s=_t.getState(),r=s.scene;if(!r)return null;return{id:r.id,scene:{...r,thumbnail_url:null},annotations:s.annotations.map((a,i)=>({...a,order_index:i,translations:void 0})),translations:Object.values(s.translations).flat(),quiz:Yb("quizzes")[0]??null,quizQuestions:Yb("quiz_questions"),thumbnail:null,updatedAt:new Date().toISOString()}}};')
replace('(0,mhe.createRoot)(document.getElementById("root")).render((0,ghe.jsx)(hhe,{}));','window.__damMount=()=>{(0,mhe.createRoot)(document.getElementById("root")).render((0,ghe.jsx)(hhe,{}));};window.dispatchEvent(new Event("dam-studio-ready"));')
replace('if(!t.length)throw new pA("Choose a model file first.");','if(!t.length)throw new pA("Choose a model file first.");if(t.reduce((sum,file)=>sum+file.size,0)>52428800)throw new pA("Choose model files totaling no more than 50 MB.");')
replace('Wne(new Uint8Array(await y.arrayBuffer()))','Wne(new Uint8Array(await y.arrayBuffer()),{filter:window.__damStudio.zipFilter()})')
replace('return v&&l.get(v)||l.get(Cd(b).toLowerCase())||y','return v&&l.get(v)||l.get(Cd(b).toLowerCase())||(()=>{throw new pA("Missing model resource. Include all textures and sidecar files; remote resources are disabled.")})()')
assert s.count(':[0,2,5]')==3
s=s.replace(':[0,2,5]',':[0,1.1,3.3]')
# Correct the embedded app’s storage claims: its session is memory-only; DAM owns persistence.
s=s.replace('Saved on this computer','Changes sent to workspace').replace('Works offline','Annotation Studio').replace('No internet needed.','').replace('Build 3D lessons. Present them in class. No internet needed.','Build an interactive 3D lesson, then add it to your teaching materials.')
s=s.replace('Teach with 3D Studio','Annotation Studio').replace('Works fully offline','Saved privately in your Void Space workspace')
replace('qb=512*1024*1024,fV=200*1024*1024,pV=4096','qb=100*1024*1024,fV=50*1024*1024,pV=1024')
colors={'#4f46e5':'#c55425','#818cf8':'#e9a078','#6366f1':'#d66b37','rgba(79,70,229':'rgba(197,84,37','rgba(99,102,241':'rgba(214,107,55'}
for old,new in colors.items():s=s.replace(old,new)
(target/'app.js').write_text(s)
for file in ['runtime.js','README.txt']:(target/file).write_bytes((source/file).read_bytes())
css=(source/'app.css').read_text()
for old,new in colors.items():css=css.replace(old,new)
(target/'app.css').write_text(css)
(target/'SOURCE.json').write_text(json.dumps({'name':'Teach with 3D Studio','author':'Prof. Abhi Mitra, Future Nexus Labs, Centurion University','source':'User-supplied Teach-with-3D-Studio folder','originalSha256':{f:hashlib.sha256((source/f).read_bytes()).hexdigest() for f in ['app.js','runtime.js','app.css']},'adaptations':['Memory-only sandbox storage','Parent message bridge and delayed mount','50 MB model import bound and ZIP expansion limits','No remote model resources','Workspace persistence copy']},indent=2)+'\n')
