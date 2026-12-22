// Vier ergänzende Buchformulare (#1060), echte YAML-Ergebnisse und Schreibsperren.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const harness = require("./harness-web.cjs");
const ROOT = path.join(__dirname,"../../.."), schema = fs.readFileSync(path.join(ROOT,"schemas/ghostwriter.schema.json"),"utf8"), read = p => p.startsWith("apps/web/") ? harness.read(p.slice(9)) : fs.readFileSync(path.join(ROOT,p),"utf8");
const HEAD = "a".repeat(40), GY = '# Erhalten\nproject:\n  title: Test\n  language: de\n  author: Autor\nai_settings:\n  hallucination_policy: strict\n  source_policy: required\n  uncertainty_policy: explicit\n  creativity: balanced\n  web_research: research\nai_providers:\n  default:\n    provider: chat\n    model: native\n  research:\n    provider: openai\n    model: original-model\n    search_options:\n      tavily:\n        keyless: true\n  services:\n    openai:\n      access: api\n      model: My-Model\n      price_input_per_mtok: 2\nworkflow:\n  current_phase: writing\n  current_chapter_id: null\n  current_section_id: null\nanalysis:\n  auto_after_chapter: [characters]\n  languagetool:\n    words: [Alt]\nstructure:\n  chapters: []\n';
function make(opts={}){
 const files={"ghostwriter.yml":GY,"schemas/ghostwriter.schema.json":schema,"workflow.yml":'global_ai_policy:\n  hallucination_policy: strict\n  source_policy: required\n  uncertainty_policy: explicit\n  creativity: balanced\n  web_research: research\n',"approvals.yml":'authority:\n  keep: yes\nentries: []\n',...opts.files}, calls=[], a={login:"owner",user_id:1,key:"key1"};
 const c={S:{owner:"owner",repo:"books",book:{branch:"buch/a"},readRef:"buch/a",head:HEAD}, window:{},console,Date,JSON,Object,Set,Number,String, esc:String, busy(){}, needWrite(){ if(opts.reader) throw {message:"Leser"}; },roleWhy:()=>"",here:()=>({view:"project"}),confirm:msg=>{calls.push({confirm:msg}); return opts.confirm!==false;},errText:e=>e.message,failMsg:e=>({kind:"err",html:e.message}),savedMsg:t=>({kind:"ok",html:t}),show:v=>calls.push({show:v}),
 getFile:async p=>{if(!(p in files)) throw {status:404}; return {text:files[p],sha:"s"+files[p].length,commit:HEAD};},prepareWork:async()=>"ghostwriter/buch/a",changed:(f,o)=>Object.entries(f).filter(([p,v])=>v!==o[p]).map(([path,content])=>({path,content})),
 commit:async (f,m,o)=>{calls.push({files:f,message:m,opts:o}); f.forEach(x=>{files[x.path]=x.content;});return {};},
 rest:async()=>({type:"User",id:1,login:"owner"}),dlgPerson:u=>u.type==="User",dlgIsOwner:async()=>opts.owner!==false,
 GW_PORTS:{git:{account:async()=>opts.account||a,withAccount:async(a,fn)=>fn(()=>{}),repoInfo:async()=>({id:3,permissions:{push:true}}),listDir:async()=>[]}},base:()=>({})};
 vm.createContext(c); vm.runInContext(read("apps/web/vendor/js-yaml.min.js"),c); c.window.jsyaml=vm.runInContext("jsyaml",c);
 vm.runInContext(read("apps/web/projekt-einstellungen-web.js")+'\nthis.x={psExtraSave,psRulePlan,psMinimum,psSuggest,psAnalysisChanges,psProviderChanges,psCheck,psExtraInput,psLegacyRoles,psLegacyHint};',c);
 const start=(kind,extra)=>{c.S.psExtra={kind,cfg:c.window.jsyaml.load(files["ghostwriter.yml"]),scope:"owner/books/buch/a",account:a,seen:{text:files["ghostwriter.yml"],commit:HEAD},head:HEAD,used:{Recherche:["openai"]},catalog:{providers:[{id:"openai",name:"OpenAI"}]},...extra};};
 return {c,files,calls,start,cfg:()=>c.window.jsyaml.load(files["ghostwriter.yml"])};
}
(async()=>{
 let t=make(); for(const g of ["ai_disclosure","analysis","providers","rules"]) for(const a of ["open","update"]) assert.equal(typeof t.c.GW_PORTS.actions[`project.${g}.${a}`],"function");
 t.start("analysis");await t.c.x.psExtraSave("analysis",{provider:"openai",parallel:8,price_input_per_mtok:"1,2",languagetool:{words:"Neu\nNeu\nZwei",language:"de-AT"}});
 assert.equal(t.c.S.msg.kind,"ok"); assert.deepEqual(JSON.parse(JSON.stringify(t.cfg().analysis)),{auto_after_chapter:["characters"],languagetool:{words:["Neu","Zwei"],language:"de-AT"},provider:"openai",parallel:8,price_input_per_mtok:1.2});assert.match(t.files["ghostwriter.yml"],/^# Erhalten/);assert.equal(t.calls.filter(x=>x.files).length,1);assert.equal(t.calls.find(x=>x.files).opts.expected_head_sha,HEAD);
 for(const d of [{parallel:17},{parallel:1.5},{provider:"fake"},{price_input_per_mtok:-1},{parallel:true},{parallel:"Infinity"},{languagetool:{language:"bad code"}},{languagetool:{unknown:1}}]){t=make();t.start("analysis");await t.c.x.psExtraSave("analysis",d);assert.equal(t.c.S.msg.kind,"err",JSON.stringify(d));assert.equal(t.calls.some(x=>x.files),false);}
 t=make();t.start("analysis");await t.c.x.psExtraSave("analysis",{});assert.equal(t.calls.some(x=>x.files),false);assert.match(t.c.S.msg.html,/Keine Änderungen/);
 t=make();t.start("analysis");t.files["ghostwriter.yml"]+='\n# Fremd';await t.c.x.psExtraSave("analysis",{parallel:2});assert.equal(t.calls.some(x=>x.files),false);assert.match(t.c.S.msg.html,/inzwischen geändert/);
 t=make({account:{user_id:2,key:"other"}});t.start("analysis");await t.c.x.psExtraSave("analysis",{parallel:2});assert.match(t.c.S.msg.html,/Konto gewechselt/);
 t=make();t.start("analysis");t.c.S.book.branch="buch/b";await t.c.x.psExtraSave("analysis",{parallel:2});assert.match(t.c.S.msg.html,/Buch gewechselt/);
 t=make();t.start("analysis");await t.c.x.psExtraSave("analysis",{parallel:2,expected_head_sha:"b".repeat(40)});assert.match(t.c.S.msg.html,/Stand.*geändert/);assert.equal(t.calls.some(x=>x.files),false);
 t=make();t.start("providers");await t.c.x.psExtraSave("providers",{available:["openai"],services:{openai:{model:"Exact-Model",api_key_secret:"MY_OPENAI_KEY"}},roles:{research:"openai"},search_tools:["tavily"]});assert.equal(t.c.S.msg.kind,"ok");assert.equal(t.cfg().ai_providers.services.openai.price_input_per_mtok,2);assert.equal(t.cfg().ai_providers.services.openai.model,"Exact-Model");assert.equal(t.cfg().ai_providers.research.model,"original-model");assert.equal(t.cfg().ai_providers.research.search_options.tavily.keyless,true);
 // #1305: kein erfundener Modellname „native“; Altwerte bleiben stehen und werden benannt.
 assert.equal(JSON.stringify(t.c.x.psProviderChanges({},{roles:{default:"anthropic"}})).includes("native"),false,"ohne Modell wird kein native erfunden");
 assert.equal(JSON.stringify(t.c.x.psProviderChanges({},{roles:{default:"anthropic"}})),JSON.stringify([{top:"ai_providers",key:"default",value:{provider:"anthropic",model:"claude-3-5-haiku-latest"}}]),"bekannter Anbieter bekommt sein Standardmodell statt native");
 assert.equal(JSON.stringify(t.c.x.psProviderChanges({},{roles:{default:"chat"}})),JSON.stringify([{top:"ai_providers",key:"default",value:{provider:"chat",model:"native"}}]),"der Chat behält das Kennzeichen native");
 assert.equal(JSON.stringify(t.c.x.psLegacyRoles(t.cfg().ai_providers)),JSON.stringify(["default"]),"native am Standard wird erkannt");
 assert.match(t.c.x.psLegacyHint(t.cfg().ai_providers),/Altwerte: Vorgabe/);
 assert.equal(t.c.x.psLegacyHint({default:{provider:"openai",model:"gpt-4o-mini"}}),"","gültige Paare erzeugen keinen Hinweis");
 t=make();t.start("providers");await t.c.x.psExtraSave("providers",{roles:{writing:"openai"}});
 assert.equal(JSON.stringify(t.cfg().ai_providers.writing),JSON.stringify({provider:"openai",model:"gpt-4o-mini"}),"neue Rolle bekommt das Standardmodell des Anbieters");
 assert.equal(t.cfg().ai_providers.default.model,"native","bestehender Altwert bleibt stehen");
 for(const d of [{services:{openai:{api_key_secret:"sk-not-a-secret-name"}}},{services:{openai:{api_key:"never"}}},{services:{openai:{monthly_cost:-2}}},{services:{openai:{monthly_cost:Infinity}}},{services:{openai:{access:"invalid"}}},{roles:{unknown:"openai"}}]){t=make();t.start("providers");await t.c.x.psExtraSave("providers",d);assert.equal(t.c.S.msg.kind,"err",JSON.stringify(d));assert.equal(t.calls.some(x=>x.files),false);}
 // Formular ohne Änderungen schreibt weder neue Rollen noch implizite Dienstvorgaben.
 t=make();t.start("providers");t.c.S.psExtra.services=[{id:"openai",access:["api","app"]}];
 const el={available_0:{checked:false},access_0:{value:"api"},model_0:{value:"My-Model"},secret_0:{value:""},github_0:{checked:false},plan_0:{value:""},free_0:{checked:false},cost_0:{value:""},note_0:{value:""},queue_agent:{value:"manual"},search_tools:{value:""}};
 for(const r of ["default","research","brainstorming","writing","revision","fact_check"]) el["role_"+r]={value:r==="default" ? "chat" : r==="research" ? "openai" : ""};
 const unchanged=t.c.x.psExtraInput(t.c.S.psExtra,{elements:el}); await t.c.x.psExtraSave("providers",unchanged);assert.equal(t.calls.some(x=>x.files),false);assert.equal(t.files["ghostwriter.yml"],GY);
 t=make();t.start("ai_disclosure");await t.c.x.psExtraSave("ai_disclosure",{mode:"short",use_suggestion:true});assert.equal(t.c.S.msg.kind,"ok");assert.equal(t.cfg().ai_disclosure.text,"Darüber hinaus wurden KI-Werkzeuge für Recherche eingesetzt.");assert.match(t.c.x.psMinimum(t.cfg()),/Autor hat alle Inhalte geprüft/);
 t.start("ai_disclosure");await t.c.x.psExtraSave("ai_disclosure",{mode:"detailed"});assert.equal(t.cfg().ai_disclosure.text,"");t.start("ai_disclosure");await t.c.x.psExtraSave("ai_disclosure",{mode:"functions",text:"Ignoriert"});assert.equal(t.cfg().ai_disclosure.text,"");
 t=make();t.start("ai_disclosure");await t.c.x.psExtraSave("ai_disclosure",{mode:"off"});assert.equal(t.c.S.msg.kind,"err");assert.equal(t.calls.some(x=>x.files),false);
 t=make();t.start("rules");await t.c.x.psExtraSave("rules",{step:"rules",answers:{creativity:"careful"}});assert.equal(t.c.S.msg.kind,"ok");assert.equal(t.calls.some(x=>x.confirm),false);assert.equal(t.cfg().ai_settings.web_research,"mandatory");assert.equal(t.cfg().workflow.require_chapter_approval,undefined);
 t=make();t.start("rules");await t.c.x.psExtraSave("rules",{answers:{facts:"fiction",approvals:"quick"}});assert.equal(t.c.S.msg.kind,"ok");assert.equal(t.calls.filter(x=>x.confirm).length,1);assert.equal(t.cfg().workflow.require_section_writing_approval,false);assert.notEqual(t.cfg().workflow.require_section_approval,false);let ledger=t.c.window.jsyaml.load(t.files["approvals.yml"]);assert.equal(ledger.entries.length,2);assert.equal(ledger.entries[0].action,"granted");assert.equal(ledger.entries[0].by,"owner");assert.equal(ledger.entries[0].commit,HEAD);assert.equal(ledger.authority.keep,"yes");assert.equal(t.calls.find(x=>x.files).files.length,2);
 t.start("rules");await t.c.x.psExtraSave("rules",{answers:{facts:"nonfiction",approvals:"strict"}});ledger=t.c.window.jsyaml.load(t.files["approvals.yml"]);assert.equal(ledger.entries.at(-1).action,"revoked");
 t=make({confirm:false});t.start("rules");await t.c.x.psExtraSave("rules",{answers:{facts:"fiction"}});assert.equal(t.calls.some(x=>x.files),false);assert.equal(t.files["ghostwriter.yml"],GY);
 t=make({owner:false});t.start("rules");await t.c.x.psExtraSave("rules",{answers:{facts:"fiction"}});assert.equal(t.c.S.msg.kind,"err");assert.equal(t.calls.some(x=>x.files),false);
 t=make();t.start("rules");await t.c.x.psExtraSave("rules",{answers:{facts:"invalid"}});assert.equal(t.c.S.msg.kind,"err");assert.equal(t.calls.some(x=>x.files),false);
 t=make({reader:true});t.start("analysis");await t.c.x.psExtraSave("analysis",{parallel:2});assert.equal(t.calls.some(x=>x.files),false);
 t=make({owner:false,files:{"approvals.yml":"authority:\n  delegation:\n    pull_request: 1\n    review_id: 2\nentries: []\n"}});t.c.dlgCheck=async(info,pr,id,expected)=>({ok:expected.delegate_id===1&&expected.book_branch==="buch/a"});t.start("rules");await t.c.x.psExtraSave("rules",{answers:{facts:"fiction"}});assert.equal(t.c.S.msg.kind,"ok");
 t=make({owner:false,files:{"approvals.yml":"authority:\n  delegation:\n    pull_request: 1\n    review_id: 2\nentries: []\n"}});t.c.dlgCheck=async()=>({ok:false});t.start("rules");await t.c.x.psExtraSave("rules",{answers:{facts:"fiction"}});assert.equal(t.calls.some(x=>x.files),false);
 assert.equal(t.c.x.psSuggest({Recherche:["anthropic"]},"short",true,{providers:[{id:"anthropic",name:"Anthropic (Claude / Claude API)"}]}),"Darüber hinaus wurden KI-Werkzeuge für Recherche eingesetzt (Anthropic Claude).");
 // Q287: Doppelklick startet nur einen Upload; der Knopf bleibt bis zum Ende gesperrt.
 t=make();t.start("analysis");
 const submit={disabled:false,textContent:"Speichern",isConnected:true}, form={querySelector:()=>submit}; t.c.$=()=>form;
 let releaseUpload; t.c.GW_PORTS.git.withAccount=async(a,fn)=>{await new Promise(resolve=>{releaseUpload=resolve;});return fn(()=>{});};
 const firstSave=t.c.x.psExtraSave("analysis",{parallel:2});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(submit.disabled,true);assert.equal(submit.textContent,"Wird hochgeladen …");
 const secondSave=t.c.x.psExtraSave("analysis",{parallel:3});
 await secondSave;
 releaseUpload();await firstSave;
 assert.equal(t.calls.filter(x=>x.files).length,1,"genau ein Commit");
 assert.equal(submit.disabled,false);assert.equal(submit.textContent,"Speichern");
 // #1766 (Q480): Website des Buchs – nur geänderte Felder, public je Kapitel/Abschnitt in genau einer Zeile
 const GYW='# Bleibt\nproject:\n  title: Test\npublic:\n  show: true\n  content: approved\nstructure:\n  chapters:\n  - id: ch-01\n    title: Eins\n    path: chapters/01\n    status: approved\n    sections:\n    - id: sec-01-01\n      title: Erster\n      path: chapters/01/sections/01.md\n  - id: ch-02\n    title: Zwei\n    path: chapters/02\n    status: approved\n    sections:\n    - id: sec-02-01\n      title: Zweiter\n      path: chapters/02/sections/01.md\n';
 const gyw=()=>({files:{"ghostwriter.yml":GYW}});
 t=make(gyw());t.start("website");await t.c.x.psExtraSave("website",{public:{show:true,content:"draft",downloads:["pdf"],notices:["Nicht zur Navigation"],license:"CC BY 4.0"},visibility:[{id:"ch-02",value:false},{id:"sec-01-01",value:true}]});
 assert.equal(t.c.S.msg.kind,"ok");assert.equal(t.calls.filter(x=>x.files).length,1);
 assert.equal(t.calls.find(x=>x.files).opts.action,"project.settings.update");assert.match(t.calls.find(x=>x.files).message,/Website \(Buch\) geändert/);
 const w=t.cfg().public;assert.equal(w.show,true);assert.equal(w.content,"draft");assert.deepEqual(JSON.parse(JSON.stringify(w.downloads)),["pdf"]);assert.deepEqual(JSON.parse(JSON.stringify(w.notices)),["Nicht zur Navigation"]);assert.equal(w.license,"CC BY 4.0");
 assert.match(t.files["ghostwriter.yml"],/^# Bleibt/);assert.equal((t.files["ghostwriter.yml"].match(/show: true/g)||[]).length,1,"show wird nicht doppelt geschrieben");
 const wch=t.cfg().structure.chapters;assert.equal(wch[1].public,false);assert.equal(wch[0].public,undefined);assert.equal(wch[0].sections[0].public,true);assert.equal(wch[1].sections[0].public,undefined);
 assert.match(t.files["ghostwriter.yml"],/  - id: ch-02\n    title: Zwei\n    path: chapters\/02\n    status: approved\n    public: false\n    sections:/,"Kapitelzeile vor sections eingefügt");
 assert.match(t.files["ghostwriter.yml"],/    - id: sec-01-01\n      title: Erster\n      path: chapters\/01\/sections\/01\.md\n      public: true\n/,"Abschnittszeile nach dem letzten Feld");
 // Nichts geändert: kein Commit; Vorgaben werden nicht ausgeschrieben; Entfernen nimmt die Zeile wieder weg
 t=make(gyw());t.start("website");await t.c.x.psExtraSave("website",{public:{show:true,content:"approved",downloads:[],notices:[],license:""},visibility:[]});assert.equal(t.calls.some(x=>x.files),false);assert.match(t.c.S.msg.html,/Keine Änderungen/);
 t=make(gyw());t.start("website");await t.c.x.psExtraSave("website",{public:{show:false,content:"",downloads:[],notices:[],license:""},visibility:[{id:"ch-01",value:null}]});
 assert.equal(t.cfg().public,undefined,"leerer Block entfällt");assert.doesNotMatch(t.files["ghostwriter.yml"],/public:/);
 t=make(gyw());t.start("website");await t.c.x.psExtraSave("website",{public:{show:true,content:"approved",downloads:[],notices:[],license:""},visibility:[{id:"ch-02",value:false}]});
 assert.equal(t.cfg().structure.chapters[1].public,false);t.start("website");
 await t.c.x.psExtraSave("website",{public:{show:true,content:"approved",downloads:[],notices:[],license:""},visibility:[{id:"ch-02",value:null}]});
 assert.equal(t.cfg().structure.chapters[1].public,undefined);assert.doesNotMatch(t.files["ghostwriter.yml"],/public: false/);
 // Unbekannte Angaben und fremde Einträge werden abgewiesen, nichts geschrieben
 for(const [d,re] of [[{public:{content:"sometimes"}},/content/],[{public:{show:true},visibility:[{id:"ch-99",value:true}]},/ch-99/],[{unknown:1},/Unbekannte Website-Eingabe/],[{public:{downloads:["PDF!"]}},/downloads/]]){
   t=make(gyw());t.start("website");await t.c.x.psExtraSave("website",d);assert.equal(t.c.S.msg.kind,"err",JSON.stringify(d));assert.match(t.c.S.msg.html,re,JSON.stringify(d));assert.equal(t.calls.some(x=>x.files),false);assert.equal(t.files["ghostwriter.yml"],GYW);
 }
 // Ohne public-Block: der Block entsteht neu, vor structure
 t=make();t.start("website");await t.c.x.psExtraSave("website",{public:{show:true,content:"draft",downloads:[],notices:[],license:""},visibility:[]});
 assert.equal(t.c.S.msg.kind,"ok");assert.match(t.files["ghostwriter.yml"],/\npublic:\n {2}show: true\n {2}content: draft\n\nstructure:/);
 // #1792 (Q489): Regal-Schalter public.standalone – nur die Änderung, Kommentare bleiben, Ausschalten entfernt den Schlüssel
 const GYS='# Bleibt\nproject:\n  title: Test\npublic:\n  show: true\n  content: approved\nstructure:\n  chapters: []\n';
 const schemaStandalone=JSON.stringify((()=>{const s=JSON.parse(schema);s.properties.public.properties.standalone={type:"boolean"};return s;})());
 const schemaOhne=JSON.stringify((()=>{const s=JSON.parse(schema);delete s.properties.public.properties.standalone;return s;})());
 const mitRegal=()=>({files:{"ghostwriter.yml":GYS,"schemas/ghostwriter.schema.json":schemaStandalone}});
 t=make(mitRegal());t.start("website",{inSeries:true,standaloneKnown:true});
 await t.c.x.psExtraSave("website",{public:{show:true,content:"approved",downloads:[],notices:[],license:"",standalone:true},visibility:[]});
 assert.equal(t.c.S.msg.kind,"ok");assert.equal(t.calls.filter(x=>x.files).length,1);assert.equal(t.cfg().public.standalone,true);
 assert.match(t.files["ghostwriter.yml"],/^# Bleibt/);assert.match(t.files["ghostwriter.yml"],/public:\n {2}show: true\n {2}content: approved\n {2}standalone: true\nstructure:/,"nur die neue Zeile kommt dazu");
 t.start("website",{inSeries:true,standaloneKnown:true});
 await t.c.x.psExtraSave("website",{public:{show:true,content:"approved",downloads:[],notices:[],license:"",standalone:false},visibility:[]});
 assert.equal("standalone" in t.cfg().public,false,"Ausschalten entfernt den Schlüssel");assert.doesNotMatch(t.files["ghostwriter.yml"],/standalone:/);
 // Ohne Reihe fasst das Formular den Eintrag nicht an, auch wenn er in der Datei steht
 t=make({files:{"ghostwriter.yml":GYS.replace("  content: approved","  content: approved\n  standalone: true"),"schemas/ghostwriter.schema.json":schemaStandalone}});
 t.start("website",{inSeries:false,standaloneKnown:false});
 await t.c.x.psExtraSave("website",{public:{show:true,content:"draft",downloads:[],notices:[],license:""},visibility:[]});
 assert.equal(t.cfg().public.standalone,true,"ohne Schalter bleibt der Eintrag stehen");assert.equal(t.cfg().public.content,"draft");
 // Ein Feld, das das Schema nicht kennt, wird nicht geschrieben (älterer Programmstand im Buch)
 t=make({files:{"ghostwriter.yml":GYW,"schemas/ghostwriter.schema.json":schemaOhne}});t.start("website",{inSeries:true,standaloneKnown:true});
 await t.c.x.psExtraSave("website",{public:{show:true,content:"approved",downloads:[],notices:[],license:"",standalone:true},visibility:[]});
 assert.equal(t.c.S.msg.kind,"err");assert.match(t.c.S.msg.html,/unbekanntes Feld/);assert.equal(t.calls.some(x=>x.files),false);assert.equal(t.files["ghostwriter.yml"],GYW);
 console.log("projekt-formulare.test.cjs: ok");
})().catch(e=>{console.error(e);process.exit(1);});
