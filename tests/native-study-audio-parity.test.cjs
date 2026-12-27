'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),vm=require('node:vm');
const {DatabaseSync}=require('node:sqlite');
const ROOT=path.resolve(__dirname,'..'), DB=path.join(ROOT,'android/app/src/main/assets/public/data/title-study-narration-catalog.sqlite');
const b64=s=>Buffer.from(String(s??''),'utf8').toString('base64');
function loadJs(){const ref=fs.readFileSync(path.join(ROOT,'www/js/utils/bibleReferenceSpeech.js'),'utf8').replace(/^export /gm,'');const src=fs.readFileSync(path.join(ROOT,'www/js/features/audio/titleStudyAudioSource.mjs'),'utf8').replace(/^import\s+\{[\s\S]*?\}\s+from\s+['"][^'"]+['"];\s*/gm,'').replace(/^export /gm,'');const c=vm.createContext({getTitleIndex(){},getChapterFromVersion(){},getBibleVersionMeta(){return{id:'ACF'}}});vm.runInContext(ref,c);vm.runInContext(`${src}\nglobalThis.build=buildTitleStudyAudioQueueSegments;`,c);return c.build;}
function record(row,refs){return [row.ordinal,row.study_key,row.title,row.reference,row.book_index,row.book_name,row.book_abbrev,row.chapter_index,row.chapter_number,row.start_verse_index,row.start_verse,row.end_verse,row.editorial_status,row.identification,row.explanation,row.context,row.application,row.concepts,refs.length,...refs.flatMap(x=>[x.reference_text,x.explanation])].map(b64);}
test('paridade exata do construtor Java com os 2.103 estudos nas quatro versões', {timeout:300000},()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'native-audio-parity-'));
 try {
  const java=cp.execFileSync('sh',['-lc','command -v javac']).toString().trim(), android=process.env.ANDROID_JAR||'/data/data/com.termux/files/home/android-sdk/platforms/android-36/android.jar';
  const source=path.join(ROOT,'android/app/src/main/java/com/biblia/deestudo/audio');
  const files=['RelatedReference.java','StudyCatalogRecord.java','StudyAudioSegment.java','StudyAudioSegmentBuilder.java','NativeParityRunner.java'].map(x=>path.join(source,x));
  cp.execFileSync(java,['-encoding','UTF-8','-classpath',android,'-d',tmp,...files],{stdio:'pipe'});
  const db=new DatabaseSync(DB,{readOnly:true}), build=loadJs();let studies=0,segments=0,firstMismatch=null;const perf={};
  try {
   const rows=db.prepare('SELECT * FROM studies ORDER BY ordinal').all();assert.equal(rows.length,2103);
   const refq=db.prepare('SELECT reference_ordinal,reference_text,explanation FROM related_references WHERE study_ordinal=? ORDER BY reference_ordinal');
   for(const [v,folder] of [['ACF','acf'],['Almeida 1911','alm1911'],['Bíblia Livre','blivre'],['ONBV','onbv']]){
    const bible=path.join(ROOT,'android/app/src/main/assets/public/data/bible',folder),index=JSON.parse(fs.readFileSync(path.join(bible,'index.json'),'utf8'));
    const inputs=[],expected=[],chapterCache=new Map();let t=process.hrtime.bigint();
    for(let i=0;i<rows.length;i++){
     const row=rows[i],next=rows[i+1]||null,refs=refq.all(row.ordinal);const book=index[row.book_index];if(!chapterCache.has(row.book_index))chapterCache.set(row.book_index,JSON.parse(fs.readFileSync(path.join(bible,`${row.book_index}.json`),'utf8')).chapters);const chapter=chapterCache.get(row.book_index)[row.chapter_index];
     const entry={key:row.study_key,title:row.title,reference:row.reference,bookIndex:row.book_index,bookName:row.book_name,bookAbbrev:row.book_abbrev,chapterIndex:row.chapter_index,chapterNumber:row.chapter_number,startVerseIndex:row.start_verse_index,startVerse:row.start_verse,endVerse:row.end_verse,status:row.editorial_status,study:{identificacao:row.identification,explicacao:row.explanation,contexto:row.context,aplicacao:row.application,conceitos:row.concepts,referencias:refs.map(x=>({ref:x.reference_text,explicacao:x.explanation}))}};
     const n=next?{bookName:next.book_name,chapterNumber:next.chapter_number,startVerse:next.start_verse,endVerse:next.end_verse}:null;
     const exp=build(entry,chapter,n);expected.push(exp);const fields=record(row,refs);fields.push(next?b64('NEXT'):b64('-'));if(next)fields.push(...record(next,refq.all(next.ordinal)));fields.push(b64(chapter.length),...chapter.map(b64));inputs.push(fields.join('\t'));studies++;
    }
    const javaRun=cp.spawnSync('java',['-classpath',`${tmp}${path.delimiter}${android}`,'com.biblia.deestudo.audio.NativeParityRunner'],{input:inputs.join('\n')+'\n',maxBuffer:128*1024*1024,encoding:'utf8'});assert.equal(javaRun.status,0,javaRun.stderr);const javaOut=javaRun.stdout.trimEnd().split('\n');perf[`${v}_javaBuildSeconds`]=Number(javaRun.stderr.match(/javaBuildNanos=(\d+)/)?.[1]||0)/1e9;
    assert.equal(javaOut.length,rows.length,`${v}: quantidade de respostas Java`);
    for(let i=0;i<rows.length;i++){
     if(javaOut[i].startsWith('ERROR:'))throw new Error(`${v}/${rows[i].study_key}: ${Buffer.from(javaOut[i].slice(6),'base64').toString()}`);
     const actual=javaOut[i]?javaOut[i].split('\t').map(x=>{const k=x.indexOf(':');return{text:Buffer.from(x.slice(0,k),'base64').toString(),target:Buffer.from(x.slice(k+1),'base64').toString()||null}}):[];
     const exp=expected[i];segments+=exp.length;
     if(!firstMismatch&&JSON.stringify(actual)!==JSON.stringify(exp)){let j=0;while(j<actual.length&&j<exp.length&&actual[j].text===exp[j].text&&actual[j].target===exp[j].target)j++;firstMismatch={version:v,studyKey:rows[i].study_key,segmentIndex:j,expectedCount:exp.length,actualCount:actual.length,expected:exp[j]||null,actual:actual[j]||null};}
    }
    perf[v]=Number(process.hrtime.bigint()-t)/1e9;
   }
   if(firstMismatch)assert.fail(`Paridade divergente: ${JSON.stringify(firstMismatch)}`);
   console.log(`Paridade: ${studies} comparações de estudo, ${segments} segmentos; tempos por versão (s): ${JSON.stringify(perf)}`);
  }finally{db.close();}
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
