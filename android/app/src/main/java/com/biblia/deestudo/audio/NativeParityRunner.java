package com.biblia.deestudo.audio;

import java.io.*;import java.nio.charset.StandardCharsets;import java.util.*;

/** Protocolo TSV/base64 usado pelo teste de paridade host-side. */
public final class NativeParityRunner {
 private static String d(String s){return new String(Base64.getDecoder().decode(s),StandardCharsets.UTF_8);} private static String e(String s){return Base64.getEncoder().encodeToString(s.getBytes(StandardCharsets.UTF_8));}
 private static StudyCatalogRecord rec(String[] a,int off){int i=off;int ord=Integer.parseInt(d(a[i++]));String key=d(a[i++]),title=d(a[i++]),ref=d(a[i++]);int book=Integer.parseInt(d(a[i++]));String name=d(a[i++]),abbr=d(a[i++]);int ci=Integer.parseInt(d(a[i++])),cn=Integer.parseInt(d(a[i++])),si=Integer.parseInt(d(a[i++])),sv=Integer.parseInt(d(a[i++])),ev=Integer.parseInt(d(a[i++]));String status=d(a[i++]),id=d(a[i++]),ex=d(a[i++]),cx=d(a[i++]),ap=d(a[i++]),co=d(a[i++]);int nr=Integer.parseInt(d(a[i++]));ArrayList<RelatedReference> refs=new ArrayList<>();for(int x=0;x<nr;x++)refs.add(new RelatedReference(x,d(a[i++]),d(a[i++])));return new StudyCatalogRecord(ord,key,title,ref,book,name,abbr,ci,cn,si,sv,ev,status,id,ex,cx,ap,co,refs);}
 public static void main(String[] z)throws Exception{BufferedReader in=new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8));String line;StudyAudioSegmentBuilder b=new StudyAudioSegmentBuilder();long elapsed=0;while((line=in.readLine())!=null){try{String[] a=line.split("\\t",-1);int p=0;StudyCatalogRecord cur=rec(a,p);p=19+Integer.parseInt(d(a[18]))*2;StudyCatalogRecord next=null;boolean hasNext=d(a[p++]).equals("NEXT");if(hasNext){next=rec(a,p);p+=19+Integer.parseInt(d(a[p+18]))*2;}
 int count=Integer.parseInt(d(a[p++]));ArrayList<String> verses=new ArrayList<>();for(int x=0;x<count;x++)verses.add(d(a[p++]));long start=System.nanoTime();List<StudyAudioSegment> built=b.build(cur,verses,next);elapsed+=System.nanoTime()-start;StringBuilder out=new StringBuilder();for(StudyAudioSegment s:built){if(out.length()>0)out.append('\t');out.append(e(s.text)).append(':').append(e(s.target==null?"":s.target));}System.out.println(out);
 }catch(Throwable t){System.out.println("ERROR:"+e(t.toString()));}}System.err.println("javaBuildNanos="+elapsed);}
}
