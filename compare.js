"use strict";
const J = RubricJSONDiff;
const comparison = {files:{},model:null,choices:new Map(),saved:null,loading:{before:0,after:0}};
const choiceSnapshot = () => JSON.stringify([...comparison.choices].sort());
const comparisonDirty = () => comparison.choices.size>0 && comparison.saved!==choiceSnapshot();
function showCSVMode() {
  $("comparison").hidden=true;
  $("compare-mode").hidden=false;
  $("csv-mode").hidden=true;
  $("open").hidden=false;
  $("download").hidden=false;
  $("merge-download").hidden=true;
  $("welcome").hidden=!!state.doc;
  $("workspace").hidden=!state.doc;
  error("");
}
function showComparisonMode() {
  $("comparison").hidden=false;
  $("compare-mode").hidden=true;
  $("csv-mode").hidden=false;
  $("open").hidden=true;
  $("download").hidden=true;
  $("merge-download").hidden=false;
  $("welcome").hidden=true;
  $("workspace").hidden=true;
  error("");
  renderComparison();
}
function updateJSONInput(side) {
  const loaded=comparison.files[side], draft=$(side+"-paste").value;
  const pending=!!draft.trim()&&draft!==loaded?.pastedText;
  $(side+"-load-paste").disabled=!pending;
  const status=loaded?((loaded.pastedText!==undefined?"Pasted JSON":loaded.name)+" · "+loaded.doc.ids.length+" criteria loaded"):"No JSON loaded";
  $(side+"-name").textContent=status+(pending?" · pasted text not yet applied":"");
  $("reset-comparison").hidden=!comparison.files.before&&!comparison.files.after&&!$("before-paste").value&&!$("after-paste").value;
}
async function loadJSON(side,file,pasted=false) {
  if(!file)return;
  if(comparisonDirty()&&!confirm("Replace this JSON and reset your current merge choices?"))return;
  const request=++comparison.loading[side];
  try {
    const text=await file.text();
    const doc=J.parse(text);
    if(request!==comparison.loading[side])return;
    const candidate={...comparison.files,[side]:{doc,name:file.name,pastedText:pasted?text:undefined}};
    const model=candidate.before&&candidate.after?J.compare(candidate.before.doc,candidate.after.doc):null;
    comparison.files=candidate;
    comparison.model=model;
    comparison.choices.clear();
    comparison.saved=null;
    if(!pasted)$(side+"-paste").value="";
    updateJSONInput(side);
    error("");
    renderComparison();
  } catch(e) {if(request===comparison.loading[side])error("Could not load "+side+" JSON: "+e.message);}
}
const labels={title:"Component / title",questionText:"Question",questionDescription:"Description",answerOptions:"Rating options",errorCategories:"Error categories",useAllSteps:"All steps applicable",useAllErrorCategories:"Use all error categories",repeatForRubricContext:"Repeat for rubric context",defaultScore:"Default score",fromBankId:"Bank ID"};
const fieldLabel=key=>Object.hasOwn(labels,key)?labels[key]:key;
function selectChoices(rows,side) {
  for(const r of rows)if(r.changed)comparison.choices.set(r.id,side);
  renderComparison();
}
function updateProgress() {
  const model=comparison.model;
  const total=model?.changes.length||0, resolved=comparison.choices.size;
  $("diff-progress").textContent=resolved+" of "+total+" changes resolved";
  const groups=model?.groups||[];
  const count=kind=>groups.filter(g=>g.kind===kind).length;
  $("diff-summary").textContent=count("added")+" added · "+count("removed")+" removed · "+groups.filter(g=>g.kind==="criterion"&&g.rows.some(r=>r.changed)).length+" modified criteria";
  $("merge-download").disabled=!model||resolved!==total;
  $("clear-choices").disabled=!resolved;
  $("keep-all-before").disabled=$("keep-all-after").disabled=!total;
}
function renderDiffRow(r) {
  const row=el("section","diff-row");
  const selected=comparison.choices.get(r.id);
  const header=el("div","diff-field-header");
  header.append(el("h3","diff-field-label",fieldLabel(r.label)));
  if(r.changed)header.append(el("span","diff-state "+(selected?"resolved":""),selected?"Keeping "+selected:"Unresolved"));
  row.append(header);
  const cols=el("div","diff-columns");
  const values=[r.before,r.after];
  const type=v=>v===null?"null":Array.isArray(v)?"array":typeof v;
  const typeDiff=values.every(v=>v!==J.MISSING)&&type(values[0])!==type(values[1]);
  const texts=values.map(v=>typeDiff?JSON.stringify(v,null,2):J.display(v));
  const fragments=r.changed&&values.every(v=>v!==J.MISSING)?(r.fragments??=J.diffText(...texts)):null;
  for(const [i,side] of ["before","after"].entries()){
    const missing=values[i]===J.MISSING;
    const pane=el("div","diff-pane "+(r.changed?side:"unchanged")+(selected===side?" selected":""));
    const bar=el("div","diff-pane-bar");
    const sideName=side==="before"?"Before":"After";
    bar.append(el("span","pane-label",missing?sideName+" · not present":sideName));
    if(r.changed){
      const keep=button(selected===side?"✓ Keeping "+side:("Keep "+side),"small keep-button",()=>selectChoices([r],side));
      keep.setAttribute("aria-pressed",String(selected===side));
      keep.setAttribute("aria-label","Keep "+side+" for "+fieldLabel(r.label));
      bar.append(keep);
    }
    pane.append(bar);
    const content=el("div","diff-value"+(missing?" missing":""));
    if(fragments&&texts[i]!==""){
      for(const segment of fragments[i])content.append(segment.changed?el("span","diff-mark",segment.text):document.createTextNode(segment.text));
    } else content.textContent=missing?"—":texts[i]||"(empty string)";
    pane.append(content);
    cols.append(pane);
  }
  row.append(cols);return row;
}
function renderComparison() {
  const model=comparison.model;
  $("diff-review").hidden=!model;
  $("reset-comparison").hidden=!comparison.files.before&&!comparison.files.after&&!$("before-paste").value&&!$("after-paste").value;
  updateProgress();
  if(!model)return;
  // Keep a keyboard user's focus on the same choice after re-rendering.
  const focused=document.activeElement?.dataset.focusKey;
  const cards=$("diff-cards");cards.replaceChildren();
  const q=$("diff-search").value.trim().toLowerCase();
  const hide=$("hide-unchanged").checked,pending=$("pending-only").checked;
  const matches=(g,r)=>!q||[g.title,g.id,r.label,J.display(r.before),J.display(r.after)].some(v=>String(v).toLowerCase().includes(q));
  for(const g of model.groups){
    const rows=g.rows.filter(r=>(!hide||r.changed)&&(!pending||(r.changed&&!comparison.choices.has(r.id)))&&matches(g,r));
    if(!rows.length)continue;
    const card=el("article","criterion diff-card");
    const header=el("div","criterion-header");
    const info=el("div","diff-group-info");
    const title=el("h2","criterion-title",String(g.title));
    const kind=g.kind==="added"?"Added":g.kind==="removed"?"Removed":g.rows.some(r=>r.changed)?"Modified":"Unchanged";
    title.append(el("span","diff-badge "+kind.toLowerCase(),kind));
    info.append(title);
    if(["criterion","added","removed"].includes(g.kind))info.append(el("div","muted diff-id",g.id));
    header.append(info);
    const changed=g.rows.filter(r=>r.changed);
    if(changed.length>1){
      const actions=el("div","actions");
      for(const side of ["before","after"]){
        const keep=button("Keep "+side+" for all","small",()=>selectChoices(changed,side));
        keep.classList.toggle("group-selected",changed.every(r=>comparison.choices.get(r.id)===side));
        keep.dataset.focusKey=JSON.stringify([g.kind,g.id,side]);
        actions.append(keep);
      }
      header.append(actions);
    }
    card.append(header);
    for(const r of rows){
      const row=renderDiffRow(r);
      row.querySelectorAll(".keep-button").forEach((b,i)=>b.dataset.focusKey=JSON.stringify([r.id,i]));
      card.append(row);
    }
    cards.append(card);
  }
  $("diff-empty").hidden=!!cards.children.length;
  $("diff-empty").textContent=model.changes.length===0?"The two rubrics are identical.":pending?"No matching unresolved changes.":"No matching differences. Try another filter.";
  if(focused)[...cards.querySelectorAll("button")].find(b=>b.dataset.focusKey===focused)?.focus({preventScroll:true});
}
function exportMerged() {
  try {
    const result=J.merge(comparison.model,comparison.choices);
    const text=JSON.stringify(result,null,2)+"\n";
    const url=URL.createObjectURL(new Blob([text],{type:"application/json;charset=utf-8"}));
    const link=el("a");link.href=url;link.download=comparison.files.after.name.replace(/\.json$/i,"")+"-merged.json";
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    comparison.saved=choiceSnapshot();
    error("");
  }catch(e){error("Could not export merged JSON: "+e.message);}
}
$("compare-mode").onclick=$("compare-welcome").onclick=showComparisonMode;
$("csv-mode").onclick=showCSVMode;
for(const side of ["before","after"]) {
  $(side+"-file").onchange=e=>{const file=e.target.files[0];e.target.value="";loadJSON(side,file);};
  const paste=$(side+"-paste"), usePaste=$(side+"-load-paste");
  paste.oninput=()=>updateJSONInput(side);
  usePaste.onclick=()=>{
    const text=paste.value;
    if(text.trim())loadJSON(side,{name:side+".json",text:()=>text},true);
  };
}
$("reset-comparison").onclick=()=>{
  if(comparisonDirty()&&!confirm("Start a new comparison and discard current merge choices?"))return;
  comparison.files={};comparison.model=null;comparison.choices.clear();comparison.saved=null;
  for(const side of ["before","after"]){
    comparison.loading[side]++;
    $(side+"-file").value="";
    $(side+"-paste").value="";
    $(side+"-load-paste").disabled=true;
    $(side+"-name").textContent="No JSON loaded";
  }
  $("diff-search").value="";$("hide-unchanged").checked=true;$("pending-only").checked=false;
  error("");renderComparison();
};
$("keep-all-before").onclick=()=>selectChoices(comparison.model.changes,"before");
$("keep-all-after").onclick=()=>selectChoices(comparison.model.changes,"after");
$("clear-choices").onclick=()=>{comparison.choices.clear();renderComparison();};
$("hide-unchanged").onchange=$("pending-only").onchange=$("diff-search").oninput=renderComparison;
$("merge-download").onclick=exportMerged;
window.addEventListener("beforeunload",e=>{if(comparisonDirty()){e.preventDefault();e.returnValue="";}});
