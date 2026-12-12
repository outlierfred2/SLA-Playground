"use strict";
const C = RubricCSV;
const $ = id => document.getElementById(id);
const state = {doc:null,name:"rubric.csv",editing:new Set(),saved:null};
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
const button = (name, cls, fn) => {
  const b = el("button",cls,name); b.type = "button"; b.addEventListener("click",fn); return b;
};
const val = (row,key) => row[state.doc.index[key]] ?? "";
const snapshot = () => JSON.stringify(state.doc?.groups);
const dirty = () => state.doc && state.saved !== snapshot();
const bool = value => value.toLowerCase() === "true";
function error(message) {
  $("error").hidden = !message;
  $("error").textContent = message || "";
  if (message) $("error").scrollIntoView({block:"nearest",behavior:"smooth"});
}
function summary() {
  const groups = state.doc.groups;
  const options = groups.reduce((sum,g) => sum+g.rows.length,0);
  $("summary").textContent = groups.length+" criteria · "+options+" rating options";
  $("status").textContent = dirty() ? "● Unsaved changes" : "No unsaved changes";
  $("status").classList.toggle("dirty",!!dirty());
}
function start(doc,name) {
  if (typeof showCSVMode === "function") showCSVMode();
  state.doc=doc; state.name=name; state.editing.clear(); state.saved=snapshot();
  $("welcome").hidden=true; $("workspace").hidden=false;
  $("download").disabled=false; $("filename").textContent=name; $("search").value="";
  error(""); render();
}
function canReplace() { return !dirty() || confirm("Discard unsaved edits and open a different rubric?"); }
async function importFile(file) {
  if (!file || !canReplace()) return;
  try {
    // TextDecoder(ignoreBOM) preserves a UTF-8 BOM for a lossless export.
    const source = new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
    start(C.readRubric(source),file.name);
  } catch(e) { error("Could not import CSV: "+e.message); }
}
function newId() {
  return globalThis.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c => (c==="x" ? Math.random()*16|0 : Math.random()*4|8).toString(16));
}
function field(label,row,key,type="text",full=false) {
  const wrap=el("label","field"+(full?" full":""));
  wrap.append(el("span","field-label",label));
  let input;
  if(type==="boolean") {
    input=el("select");
    const values=[["","Not specified"],["true","Yes"],["false","No"]];
    if (!values.some(([v])=>v===val(row,key))) values.push([val(row,key),val(row,key)]);
    for(const [v,t] of values) {const option=el("option","",t); option.value=v; input.append(option);}
  } else if(type==="area") {
    input=el("textarea"); input.rows=Math.min(16,Math.max(3,val(row,key).split(/\r?\n/).length+Math.floor(val(row,key).length/125)));
  } else {
    input=el("input"); input.type="text";
    if(type==="score") input.inputMode="decimal";
  }
  input.value=val(row,key);
  input.addEventListener("input",() => {row[state.doc.index[key]]=input.value;summary();});
  wrap.append(input); return wrap;
}
function highlight(node,text) {
  const re=/\[(?:Non-Fail\b[^\]\n]*|Fail\b[^\]\n]*|No Issues)\]/gi;
  let prev=0;
  for(const m of text.matchAll(re)) {
    node.append(document.createTextNode(text.slice(prev,m.index)));
    const cls=/^\[non-fail/i.test(m[0])?"nonfail":/^\[fail/i.test(m[0])?"fail":"pass";
    node.append(el("span","token "+cls,m[0])); prev=m.index+m[0].length;
  }
  node.append(document.createTextNode(text.slice(prev)));
}
function preview(g,card) {
  const row=g.rows[0];
  card.append(el("div","question",val(row,"questionText")||"Untitled question"));
  if(val(row,"questionDescription")) card.append(el("p","description",val(row,"questionDescription")));
  card.append(el("div","steps","Steps applicable: "+(bool(val(row,"useAllSteps"))?"All":val(row,"stepIds")||"Not specified")));
  const options=el("section","options");
  options.append(el("h3","section-heading","Rating options"));
  for(const r of g.rows) {
    const option=el("div","option");
    const body=el("div","option-body");
    const text=el("div","option-text");
    highlight(text,val(r,"answerOptionText")||"Empty rating option");
    body.append(text);
    const token=val(r,"answerOptionText").match(/\[(?:Non-Fail|Fail)\b[^\]\n]*\]/i)?.[0];
    const categories=val(row,"errorCategories").split(";").map(s=>s.trim()).filter(s=>token&&s.includes(token));
    const details=[...categories];
    if(bool(val(r,"answerOptionRequiresJustification"))) details.push("Justification required");
    if(details.length) body.append(el("div","option-meta",details.join(" · ")));
    const score = val(r,"answerOptionScore");
    const scoreClass = ({"2":"fail","3":"nonfail","5":"pass"})[score.trim()] || "";
    option.append(body,el("span","score "+scoreClass,score||"—"));
    options.append(option);
  }
  card.append(options);
}
function editor(g,card) {
  const row=g.rows[0], edit=el("section","editor"), fields=el("div","fields");
  fields.append(field("Component / title",row,"title","text",true),field("Question",row,"questionText","area",true),field("Description",row,"questionDescription","area",true),field("Required criterion",row,"required","boolean"),field("All steps applicable",row,"useAllSteps","boolean"),field("Step IDs",row,"stepIds","text",true),field("Error categories (semicolon-separated)",row,"errorCategories","area",true),field("Use all error categories",row,"useAllErrorCategories","boolean"),field("Rubric failure type",row,"rubricFailureType"));
  edit.append(fields);
  const advanced=el("details","advanced"); advanced.append(el("summary","","Criterion ID and additional columns"));
  const advFields=el("div","fields"); advFields.append(field("Criterion ID",row,"id","text",true));
  for(const key of state.doc.headers.filter(h=>!C.HEADERS.includes(h)&&!h.startsWith("answerOption"))) advFields.append(field(key,row,key,"area",true));
  advanced.append(advFields); edit.append(advanced);
  const options=el("section","options"); options.append(el("h3","section-heading","Rating options"));
  g.rows.forEach((r,i)=>{
    const wrapper=el("div","edit-option"),heading=el("div","option-heading");
    heading.append(el("span","","Option "+(i+1)));
    const remove=button("Remove","small danger",()=>{
      if(!confirm("Remove this rating option?"))return;
      try{C.removeOption(state.doc,g,i);render();}catch(e){error(e.message);}
    });
    remove.disabled=g.rows.length===1; heading.append(remove);
    wrapper.append(heading,field("Rating text",r,"answerOptionText","area"));
    const controls=el("div","option-controls");
    controls.append(field("Score",r,"answerOptionScore","score"),field("Requires justification",r,"answerOptionRequiresJustification","boolean"));
    wrapper.append(controls);
    for(const key of state.doc.headers.filter(h=>!C.HEADERS.includes(h)&&h.startsWith("answerOption"))) wrapper.append(field(key,r,key,"area"));
    options.append(wrapper);
  });
  options.append(button("+ Add rating option","add-option",()=>{C.addOption(state.doc,g);render();}));
  edit.append(options);
  const bottom=el("div","editor-bottom");
  bottom.append(button("Delete criterion","danger",()=>{
    if(!confirm("Delete this criterion and all its rating options?"))return;
    state.doc.groups.splice(state.doc.groups.indexOf(g),1);state.editing.delete(g);render();
  }),button("Done","primary",()=>{state.editing.delete(g);render();}));
  edit.append(bottom); card.append(edit);
}
function render() {
  summary();
  const query=$("search").value.trim().toLowerCase();
  const groups=state.doc.groups, visible=groups.filter(g=>!query||g.rows.some(r=>r.some(v=>v.toLowerCase().includes(query))));
  const cards=$("cards"); cards.replaceChildren();
  $("shown").textContent="Showing "+visible.length+" of "+groups.length+" criteria";
  $("empty").hidden=!!visible.length;
  $("expand").textContent=visible.length&&visible.every(g=>state.editing.has(g))?"Finish editing all":"Edit all";
  for(const g of visible) {
    const editing=state.editing.has(g), row=g.rows[0], card=el("article","criterion");
    const header=el("div","criterion-header"),title=el("h2","criterion-title");
    title.append(el("span","number",(groups.indexOf(g)+1)+"."),document.createTextNode("Component: "+(val(row,"title")||"Untitled")));
    if(bool(val(row,"required")))title.append(el("span","required","Required"));
    header.append(title,button(editing?"Done":"Edit","small",()=>{editing?state.editing.delete(g):state.editing.add(g);render();}));
    card.append(header); editing?editor(g,card):preview(g,card); cards.append(card);
  }
}
function downloadText(text,name,format) {
  const url=URL.createObjectURL(new Blob([text],{type:(format==="csv"?"text/csv":"application/json")+";charset=utf-8"}));
  const link=el("a");link.href=url;link.download=name;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function exportFile() {
  try {
    const ids=new Set();
    for(const g of state.doc.groups) {
      const id=val(g.rows[0],"id");
      if(!id.trim()||ids.has(id)) throw new Error("Each criterion must have a nonblank, unique ID.");
      ids.add(id);
    }
    const text=C.writeRubric(state.doc);
    C.readRubric(text); // Verify the generated CSV is structurally valid before download.
    downloadText(text,state.name.replace(/\.csv$/i,"")+"-edited.csv","csv");
    state.saved=snapshot();summary();error("");
  } catch(e) {error("Could not export CSV: "+e.message);}
}
$("open").onclick=$("choose").onclick=()=>$("file").click();
$("file").onchange=e=>{const file=e.target.files[0];e.target.value="";importFile(file);};
$("new").onclick=()=>{if(canReplace())start(C.emptyRubric(),"rubric.csv");};
$("download").onclick=exportFile;
$("search").oninput=render;
$("add").onclick=()=>{const g=C.addCriterion(state.doc,newId());state.editing.add(g);$("search").value="";render();$("cards").lastElementChild?.scrollIntoView({block:"start",behavior:"smooth"});};
$("expand").onclick=()=>{
  const query=$("search").value.trim().toLowerCase();
  const visible=state.doc.groups.filter(g=>!query||g.rows.some(r=>r.some(v=>v.toLowerCase().includes(query))));
  const collapse=visible.every(g=>state.editing.has(g));
  for(const g of visible)collapse?state.editing.delete(g):state.editing.add(g);
  render();
};
document.addEventListener("dragover",e=>{if($("comparison").hidden && $("converter").hidden && e.dataTransfer.types.includes("Files")){e.preventDefault();$("welcome").classList.add("dragging");}});
document.addEventListener("dragleave",e=>{if(!e.relatedTarget)$("welcome").classList.remove("dragging");});
document.addEventListener("drop",e=>{if(!$("comparison").hidden||!$("converter").hidden){if(e.dataTransfer.files.length)e.preventDefault();return;}if(e.dataTransfer.files.length){e.preventDefault();$("welcome").classList.remove("dragging");importFile(e.dataTransfer.files[0]);}});
window.addEventListener("beforeunload",e=>{if(dirty()){e.preventDefault();e.returnValue="";}});
