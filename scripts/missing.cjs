// the English texts of the newer pages that have no Greek one
const fs=require('fs'),path=require('path'),R=path.join(__dirname,'..','src','renderer');global.window={};for(const f of ['lang_el.js','lang_new_el.js']) eval(fs.readFileSync(path.join(R,f),'utf8'));
const have=window.LANG_EL,out=new Set();
for(const f of ['shell.js','fix.js','excel.js','wizard.js','ui.js','app.js','tools.js','guide.js','pages.js','pool.js']){const s=fs.readFileSync(path.join(R,f),'utf8'),own=/shell|fix|excel|wizard/.test(f);
 for(const m of s.matchAll(own?/"((?:[^"\\]|\\.)*)"/g:/\bT\("((?:[^"\\]|\\.)*)"/g)){const t=JSON.parse('"'+m[1]+'"');if(own&&!/^[A-Z◀{a].*[a-z]/.test(t))continue;if(own&&/^[a-z]+$/.test(t))continue;if(!(t in have))out.add(t);}}
module.exports=[...out];if(require.main===module)console.log(JSON.stringify([...out],null,0).replace(/","/g,'",\n"'));
