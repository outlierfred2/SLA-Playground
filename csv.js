/* CSV and rubric operations, shared by the browser and Node tests. */
(function(root) {
  "use strict";
  const HEADERS = ["id","title","questionText","questionDescription","required","useAllSteps","stepIds","useAllErrorCategories","errorCategories","rubricFailureType","answerOptionText","answerOptionScore","answerOptionRequiresJustification"];
  function parseCSV(source) {
    const bom = source.startsWith("\uFEFF");
    const input = bom ? source.slice(1) : source;
    const rows = [];
    let row = [], field = "", quoted = false, closed = false, started = false, newline = null;
    function pushField() { row.push(field); field = ""; closed = false; started = false; }
    function pushRow() { pushField(); rows.push(row); row = []; }
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (quoted) {
        if (ch === '"') {
          if (input[i+1] === '"') { field += '"'; i++; }
          else { quoted = false; closed = true; }
        } else field += ch;
      } else if (ch === "," || ch === "\n" || ch === "\r") {
        if (ch === ",") pushField();
        else {
          const ending = ch === "\r" && input[i+1] === "\n" ? "\r\n" : ch;
          if (!newline) newline = ending;
          if (ending.length === 2) i++;
          pushRow();
        }
      } else if (closed) {
        throw new Error("Unexpected character after a quoted CSV field (record " + (rows.length+1) + ").");
      } else if (ch === '"') {
        if (started) throw new Error("Unexpected quote in CSV record " + (rows.length+1) + ".");
        quoted = true; started = true;
      } else { field += ch; started = true; }
    }
    if (quoted) throw new Error("The CSV ends inside a quoted field.");
    if (started || closed || row.length) pushRow();
    return {rows, bom, newline: newline || "\r\n", trailingNewline: /[\r\n]$/.test(input)};
  }
  function readRubric(source) {
    const parsed = parseCSV(source);
    const [headers, ...rows] = parsed.rows;
    if (!headers || HEADERS.some(h => !headers.includes(h))) {
      const missing = HEADERS.filter(h => !headers?.includes(h));
      throw new Error("Missing required CSV columns: " + missing.join(", "));
    }
    if (new Set(headers).size !== headers.length) throw new Error("Duplicate CSV header names.");
    const index = Object.fromEntries(headers.map((h,i) => [h,i]));
    const groups = [], ids = new Set();
    for (const [i,row] of rows.entries()) {
      if (row.length !== headers.length) throw new Error("Record " + (i+2) + " has " + row.length + " columns; expected " + headers.length + ".");
      const id = row[index.id];
      if (id.trim()) {
        if (ids.has(id)) throw new Error("Duplicate criterion ID: " + id);
        ids.add(id);
        groups.push({rows:[row]});
      } else {
        if (!groups.length) throw new Error("A continuation row occurs before the first criterion ID.");
        groups.at(-1).rows.push(row);
      }
    }
    return {headers,index,groups,bom:parsed.bom,newline:parsed.newline,trailingNewline:parsed.trailingNewline,original:source,originalSnapshot:JSON.stringify(groups)};
  }
  function emptyRubric() { return readRubric(HEADERS.map(quote).join(",")); }
  function quote(value) { return '"' + String(value ?? "").replaceAll('"','""') + '"'; }
  function writeRubric(doc) {
    if (doc.originalSnapshot === JSON.stringify(doc.groups)) return doc.original;
    return (doc.bom ? "\uFEFF" : "") + [doc.headers,...doc.groups.flatMap(g => g.rows)].map(r => r.map(quote).join(",")).join(doc.newline) + (doc.trailingNewline ? doc.newline : "");
  }
  function blankRow(doc) { return doc.headers.map(() => ""); }
  function addCriterion(doc, id) {
    if (!id || doc.groups.some(g => g.rows[0][doc.index.id] === id)) throw new Error("A unique criterion ID is required.");
    const row = blankRow(doc);
    for (const [key,value] of Object.entries({id,title:"New criterion",questionText:"",required:"true",useAllSteps:"true",useAllErrorCategories:"false",answerOptionRequiresJustification:"false"})) row[doc.index[key]] = value;
    const group = {rows:[row]};
    doc.groups.push(group); return group;
  }
  function addOption(doc, group) {
    const row = blankRow(doc); row[doc.index.answerOptionRequiresJustification] = "false";
    group.rows.push(row); return row;
  }
  function removeOption(doc,group,i) {
    if (group.rows.length <= 1) throw new Error("A criterion needs at least one rating option.");
    if (i === 0) {
      // Carry criterion-level fields forward when the first rating option is deleted.
      const first = group.rows[0], next = group.rows[1];
      for (const [j,key] of doc.headers.entries()) {
        if (!key.startsWith("answerOption") && next[j] !== "") throw new Error("Cannot move criterion fields over nonblank continuation data: " + key);
      }
      for (const [j,key] of doc.headers.entries()) if (!key.startsWith("answerOption")) next[j] = first[j];
    }
    group.rows.splice(i,1);
  }
  const api = {HEADERS,parseCSV,readRubric,writeRubric,emptyRubric,addCriterion,addOption,removeOption};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.RubricCSV = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
