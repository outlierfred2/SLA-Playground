"use strict";
const converterFormats = {json:"JSON",csv:"CSV"};
const converterDrafts = {json:{text:"",name:"rubric.json"},csv:{text:"",name:"rubric.csv"}};
let converterDirection = "json", converterRequest = 0, converterTimer, converterResult = null;
const targetFormat = () => converterDirection === "json" ? "csv" : "json";
function showConverterMode() {
  $("converter").hidden=false;
  $("converter-mode").hidden=true;
  $("compare-mode").hidden=false;
  $("csv-mode").hidden=false;
  for (const id of ["welcome","workspace","comparison","open","download","merge-download","merge-csv-download"]) $(id).hidden=true;
  error("");
}
function converterStatus(message,state="ready") {
  $("converter-status").textContent=message;
  $("converter-status").dataset.state=state;
  $("converter-input").setAttribute("aria-invalid",String(state==="invalid"));
}
function clearConverterResult() {
  converterResult=null;
  $("converter-output").value="";
  $("converter-result").textContent="";
  $("converter-copy").disabled=$("converter-download").disabled=true;
  $("converter-warnings").hidden=true;
  $("converter-warning-list").replaceChildren();
}
function convertInput(delay=200) {
  clearTimeout(converterTimer);
  const request=++converterRequest, input=$("converter-input").value;
  const draft=converterDrafts[converterDirection];
  draft.text=input;
  clearConverterResult();
  if(!input.trim()){
    converterStatus("Waiting for "+converterFormats[converterDirection],"empty");
    return;
  }
  converterStatus("Converting…","checking");
  converterTimer=setTimeout(()=>{
    if(request!==converterRequest)return;
    try {
      const result=converterDirection==="json"?RubricConverter.jsonToCSV(input):RubricConverter.csvToJSON(input);
      converterResult=result;
      $("converter-output").value=result.text;
      $("converter-result").textContent=result.criteriaCount+" criteria · "+result.optionCount+" rating options";
      $("converter-copy").disabled=$("converter-download").disabled=false;
      converterStatus("✓ "+draft.name);
      $("converter-warning-list").replaceChildren(...result.warnings.map(w=>el("li","",w)));
      $("converter-warnings").hidden=!result.warnings.length;
    } catch(e) { converterStatus(e.message,"invalid"); }
  },delay);
}
function setConverterDirection(direction) {
  converterDirection=direction;
  const input=converterFormats[direction], output=converterFormats[targetFormat()];
  $("json-to-csv").setAttribute("aria-pressed",String(direction==="json"));
  $("csv-to-json").setAttribute("aria-pressed",String(direction==="csv"));
  $("converter-input-label").textContent="Input "+input;
  $("converter-output-label").textContent="Output "+output;
  $("converter-input").placeholder="Paste "+input+" or drop a file here…";
  $("converter-download").textContent="Download "+output+" ↓";
  $("converter-input").value=converterDrafts[direction].text;
  convertInput(0);
}
async function loadConverterFile(file) {
  if(!file)return;
  const direction=/\.csv$/i.test(file.name)?"csv":/\.json$/i.test(file.name)?"json":converterDirection;
  if(direction!==converterDirection)setConverterDirection(direction);
  clearTimeout(converterTimer);
  const request=++converterRequest;
  clearConverterResult();
  converterStatus("Reading file…","reading");
  try {
    const text=await file.text();
    if(request!==converterRequest)return;
    converterDrafts[direction].name=file.name;
    $("converter-input").value=text;
    convertInput(0);
  } catch(e) {
    if(request===converterRequest)converterStatus("Could not read file: "+e.message,"invalid");
  }
}
function downloadConverted() {
  if(!converterResult)return;
  const format=targetFormat();
  downloadText(converterResult.text,converterDrafts[converterDirection].name.replace(/\.(csv|json)$/i,"")+"."+format,format);
}
$("converter-mode").onclick=$("converter-welcome").onclick=showConverterMode;
$("json-to-csv").onclick=()=>setConverterDirection("json");
$("csv-to-json").onclick=()=>setConverterDirection("csv");
$("converter-input").oninput=()=>convertInput();
$("converter-clear").onclick=()=>{
  $("converter-input").value="";
  converterDrafts[converterDirection].name="rubric."+converterDirection;
  convertInput();
  $("converter-input").focus();
};
$("converter-upload").onclick=()=>$("converter-file").click();
$("converter-file").onchange=e=>{const file=e.target.files[0];e.target.value="";loadConverterFile(file);};
$("converter-download").onclick=downloadConverted;
$("converter-copy").onclick=async()=>{
  if(!converterResult)return;
  const text=converterResult.text;
  try {
    await navigator.clipboard.writeText(text);
    if(converterResult?.text===text)$("converter-result").textContent="Copied to clipboard";
  } catch {
    $("converter-output").select();
    if(converterResult?.text===text)$("converter-result").textContent="Output selected. Use your copy shortcut.";
  }
};
const converterCard=$("converter-input-card");
converterCard.addEventListener("dragover",e=>{
  if(e.dataTransfer.types.includes("Files")){e.preventDefault();converterCard.classList.add("dragging");}
});
converterCard.addEventListener("dragleave",e=>{if(!converterCard.contains(e.relatedTarget))converterCard.classList.remove("dragging");});
converterCard.addEventListener("drop",e=>{
  converterCard.classList.remove("dragging");
  if(e.dataTransfer.files.length){e.preventDefault();loadConverterFile(e.dataTransfer.files[0]);}
});
