"use strict";
const J = RubricJSONDiff;
const sides=["before","after"];
const newInput=side=>({name:side+".json",status:"empty",text:"",doc:null,message:"",request:0,timer:null});
const comparison = {inputs:Object.fromEntries(sides.map(side=>[side,newInput(side)])),model:null,choices:new Map(),saved:null,stale:false};
const choiceSnapshot = () => JSON.stringify([...comparison.choices].sort());
const comparisonDirty = () => comparison.choices.size>0 && comparison.saved!==choiceSnapshot();
function showCSVMode() {
  $("converter").hidden=true;
  $("converter-mode").hidden=false;
  $("comparison").hidden=true;
  $("compare-mode").hidden=false;
  $("csv-mode").hidden=true;
  $("open").hidden=false;
  $("download").hidden=false;
  $("merge-download").hidden=true;
  $("merge-csv-download").hidden=true;
  $("welcome").hidden=!!state.doc;
  $("workspace").hidden=!state.doc;
  error("");
}
function showComparisonMode() {
  $("converter").hidden=true;
  $("converter-mode").hidden=false;
  $("comparison").hidden=false;
  $("compare-mode").hidden=true;
  $("csv-mode").hidden=false;
  $("open").hidden=true;
  $("download").hidden=true;
  $("merge-download").hidden=false;
  $("merge-csv-download").hidden=false;
  $("welcome").hidden=true;
  $("workspace").hidden=true;
  error("");
  refreshComparison();
}
function updateJSONInput(side) {
  const input=comparison.inputs[side], status=$(side+"-name");
  const messages={empty:"Waiting for JSON",checking:"Checking JSON…",reading:"Reading file…",ready:"✓ "+(input.doc?.ids.length??0)+" criteria · "+(input.name===side+".json"?"JSON loaded":input.name),invalid:input.message};
  status.textContent=messages[input.status];
  status.dataset.state=input.status;
  $(side+"-paste").setAttribute("aria-invalid",String(input.status==="invalid"));
  $(side+"-clear").hidden=!$(side+"-paste").value&&input.status==="empty";
  $("reset-comparison").hidden=!comparison.model&&sides.every(s=>comparison.inputs[s].status==="empty");
}
function refreshComparison() {
  const before=comparison.inputs.before,after=comparison.inputs.after;
  const notice=$("comparison-notice");
  let message="", warning=false;
  const previousModel=comparison.model;
  comparison.stale=true;
  if(before.status==="ready"&&after.status==="ready") {
    try{
      const old=comparison.model;
      if(!old||old.before!==before.doc||old.after!==after.doc){
        const next=J.compare(before.doc,after.doc), previousCount=comparison.choices.size;
        comparison.choices=J.carryChoices(old,next,comparison.choices);
        if(!old||JSON.stringify(old.before.data)!==JSON.stringify(next.before.data)||JSON.stringify(old.after.data)!==JSON.stringify(next.after.data))comparison.saved=null;
        comparison.model=next;
        if(previousCount>comparison.choices.size)message="Updated comparison. Unchanged decisions were kept; changed decisions need review.";
      }
      comparison.stale=false;
    }catch(e){message=e.message;warning=true;}
  } else if(sides.some(side=>comparison.inputs[side].status==="invalid")){
    message=comparison.model?"Fix the JSON above to update the comparison. Previous decisions are preserved.":"Fix the JSON above to begin comparing.";warning=true;
  } else if(sides.some(side=>["checking","reading"].includes(comparison.inputs[side].status))){
    message="Updating comparison…";
  } else {
    message="Add valid JSON to both sides to compare.";
  }
  notice.textContent=message;
  notice.hidden=!message;
  notice.classList.toggle("warning",warning);
  $("diff-review").inert=comparison.stale;
  $("diff-review").classList.toggle("stale",comparison.stale);
  if(previousModel!==comparison.model)renderComparison();
  else {
    $("diff-review").hidden=!comparison.model;
    updateProgress();
  }
}
function queueJSON(side,delay=300) {
  const input=comparison.inputs[side], text=$(side+"-paste").value;
  clearTimeout(input.timer);
  const request=++input.request;
  input.status=text.trim()?"checking":"empty";
  updateJSONInput(side);
  refreshComparison();
  if(!text.trim())return;
  input.timer=setTimeout(()=>{
    if(input!==comparison.inputs[side]||request!==input.request)return;
    try {
      if(input.text!==text||!input.doc)input.doc=J.parse(text);input.text=text;input.status="ready";input.message="";
    }catch(e){input.status="invalid";input.message="Invalid rubric JSON: "+e.message;}
    updateJSONInput(side);refreshComparison();
  },delay);
}
async function loadJSON(side,file) {
  if(!file)return;
  const input=comparison.inputs[side];
  clearTimeout(input.timer);
  const request=++input.request;
  input.status="reading";
  updateJSONInput(side);refreshComparison();
  try{
    const text=await file.text();
    if(input!==comparison.inputs[side]||request!==input.request)return;
    input.name=file.name;
    $(side+"-paste").value=text;
    queueJSON(side,0);
  }catch(e){
    if(input!==comparison.inputs[side]||request!==input.request)return;
    input.status="invalid";input.message="Could not read file: "+e.message;
    updateJSONInput(side);refreshComparison();
  }
}
const labels={title:"Component / title",questionText:"Question",questionDescription:"Description",answerOptions:"Rating options",errorCategories:"Error categories",useAllSteps:"All steps applicable",useAllErrorCategories:"Use all error categories",repeatForRubricContext:"Repeat for rubric context",defaultScore:"Default score",fromBankId:"Bank ID"};
const fieldLabel=key=>Object.hasOwn(labels,key)?labels[key]:key;
function selectChoices(rows,side) {
  if(comparison.stale)return;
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
  $("merge-download").disabled=$("merge-csv-download").disabled=comparison.stale||!model||resolved!==total;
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
function exportMerged(format="json") {
  try {
    if(comparison.stale||!comparison.model)return;
    const result=J.merge(comparison.model,comparison.choices);
    const csv=format==="csv";
    const converted=csv?RubricConverter.jsonToCSV(JSON.stringify(result)):{text:JSON.stringify(result,null,2)+"\n",warnings:[]};
    if(converted.warnings.length&&!confirm(converted.warnings.join("\n\n")+"\n\nExport CSV anyway? You can export JSON to retain all fields."))return;
    downloadText(converted.text,comparison.inputs.after.name.replace(/\.json$/i,"")+"-merged."+format,format);
    comparison.saved=choiceSnapshot();
    error("");
  }catch(e){error("Could not export merged "+format.toUpperCase()+": "+e.message);}
}
$("compare-mode").onclick=$("compare-welcome").onclick=showComparisonMode;
$("csv-mode").onclick=showCSVMode;
for(const side of sides) {
  const paste=$(side+"-paste"), fileInput=$(side+"-file"), card=$(side+"-card");
  $(side+"-upload").onclick=()=>fileInput.click();
  fileInput.onchange=e=>{const file=e.target.files[0];e.target.value="";loadJSON(side,file);};
  paste.oninput=()=>queueJSON(side);
  $(side+"-clear").onclick=()=>{
    paste.value="";
    comparison.inputs[side].name=side+".json";
    queueJSON(side);
    paste.focus();
  };
  card.addEventListener("dragover",e=>{
    if(e.dataTransfer.types.includes("Files")){e.preventDefault();card.classList.add("dragging");}
  });
  card.addEventListener("dragleave",e=>{if(!card.contains(e.relatedTarget))card.classList.remove("dragging");});
  card.addEventListener("drop",e=>{
    card.classList.remove("dragging");
    if(!e.dataTransfer.files.length)return;
    e.preventDefault();loadJSON(side,e.dataTransfer.files[0]);
  });
}
$("reset-comparison").onclick=()=>{
  if(comparisonDirty()&&!confirm("Start a new comparison and discard current merge choices?"))return;
  comparison.model=null;comparison.choices.clear();comparison.saved=null;
  for(const side of sides){
    clearTimeout(comparison.inputs[side].timer);
    comparison.inputs[side].request++;
    comparison.inputs[side]=newInput(side);
    $(side+"-file").value="";
    $(side+"-paste").value="";
    updateJSONInput(side);
  }
  $("diff-search").value="";$("hide-unchanged").checked=true;$("pending-only").checked=false;
  error("");refreshComparison();
};
$("keep-all-before").onclick=()=>selectChoices(comparison.model.changes,"before");
$("keep-all-after").onclick=()=>selectChoices(comparison.model.changes,"after");
$("clear-choices").onclick=()=>{comparison.choices.clear();renderComparison();};
$("hide-unchanged").onchange=$("pending-only").onchange=$("diff-search").oninput=renderComparison;
$("merge-download").onclick=()=>exportMerged("json");
$("merge-csv-download").onclick=()=>exportMerged("csv");
window.addEventListener("beforeunload",e=>{if(comparisonDirty()){e.preventDefault();e.returnValue="";}});
