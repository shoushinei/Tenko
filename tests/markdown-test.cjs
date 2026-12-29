// Rosters from Markdown tables (markdown.js) and pasted text (roster.js). No browser. All names are made up.
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
const ctx={crypto:require('crypto').webcrypto};vm.createContext(ctx);
for(const f of ['files.js','match.js','roster.js','markdown.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension',f),'utf8'),ctx);
const read=t=>JSON.parse(JSON.stringify(ctx.markdownRosters(t))).map(t=>({title:t.title,rows:t.rows.map(({key,...r})=>r)}));
const names=t=>read(t).map(t=>[t.title,t.rows.map(r=>r.name)]);
// A page exported from a wiki tool: attributes, highlights, entities, full-width spaces, a second table, images.
const page=`## **■メンバー一覧**

※書き方は [手順](https://example.com/a#:~:text=x) を参照 &#12288;[注意]{.highlight className="pink"}

| **開始日** {.cell colwidth="100"} | **名前** {.cell colwidth="156"} | **カタカナ** {.cell} | **社員番号** {.cell} | **備考** |
| --- | --- | --- | --- | --- |
| 2026/04/01 | 青木 真央 | アオキ　マオ | 1001 |  |
| 2026/04/01 | [石井 健太]{.textStyle color="" backgroundColor=""} {} | イシイ&#12288;ケンタ | [1002]{.textStyle} {} | 対象外、休み |
| 2026/05/01 | CHEN WEI MING | チェン ウェイミン | 1003 |  |
| 2026/06/01 |  |  |  | 空き |

# ■異動予定

| **名前** | **いつから** |
| --- | --- |
| 青木真央 | 1月6日から |

### ■編集のしかた
![](a/b.png){width="99"}

| 日付 | 予定 |
|---|---|
| 1/6 | 会議 |
`;
const [main,move]=read(page);
assert.deepEqual(main,{title:'メンバー一覧',rows:[
  {name:'青木 真央',kana:'アオキ マオ',num:'',dept:'',aliases:[]},{name:'石井 健太',kana:'イシイ ケンタ',num:'',dept:'',aliases:[]},
  {name:'CHEN WEI MING',kana:'チェン ウェイミン',num:'',dept:'',aliases:[]}]});
assert.deepEqual(move.rows.map(r=>r.name),['青木真央']);assert.equal(read(page).length,2);
assert(!JSON.stringify(read(page)).includes('100'),'employee numbers are not taken');
// The reading makes someone shown in katakana a candidate.
assert.equal(ctx.relation(main.rows[0],{name:'アオキ マオ'})[0],1);
// Plain GitHub style: no outer pipes, alignment, links, bold, escapes, 別名, English headings, CRLF, BOM.
assert.deepEqual(names('\uFEFF# Team A\r\n\r\nNo | Name | Alias\r\n:-: | :-- | --:\r\n1 | **Mei Tanaka** | mei、Mei T.\r\n2 | [Ken O\'Neil](https://example.com) | \r\n3 | A \\| B &amp; C | \r\n'),[['Team A',['Mei Tanaka',"Ken O'Neil",'A | B & C']]]);
assert.deepEqual(read('| 氏名 | 別名 |\n|---|---|\n| 林 結衣 | Yui H.、ゆい |')[0].rows[0].aliases,['Yui H.','ゆい']);
assert.deepEqual(names('| 姓 | 名 |\n|---|---|\n| 林 | 結衣 |'),[['',['林 結衣']]]);
assert.deepEqual(names('| 氏名 |\n|---|\n| 林 結衣 |\n| 大野 拓海 |'),[['',['林 結衣','大野 拓海']]]);
// Tables inside code are examples; a file without names is refused with a reason.
assert.throws(()=>read('```\n| 氏名 |\n|---|\n| 例 |\n```'),/見出しがある表/);
assert.throws(()=>read('# メモ\n- 青木 真央\n'),/見出しがある表/);
assert.throws(()=>read('| 氏名 |\n|---|\n'),/見出しがある表/);
assert.throws(()=>read('| 氏名 | 部署 |\n|---|---|\n| | 東京 |'),/見出しがある表/);
assert.deepEqual(names('| 氏名 |\n|---|\n| &#x110000; &#99999999; &foo; |')[0][1].length,1);
// Pasted text (roster.js) knows the same headings as files, in a list, in CSV and in columns copied from Excel.
const pasted=t=>ctx.pastedRows(t).map(r=>[r.name,...r.aliases].join('|')).join(',');
for(const head of ['氏名','名前','お名前','姓名','参加者名'])for(const text of [head+'\n林 結衣\n大野 拓海',head+',よみ\n林 結衣,はやし\n大野 拓海,',head+'\t別名\n林 結衣\t\n大野 拓海\t'])
  assert.equal(pasted(text),'林 結衣,大野 拓海',text);
assert.equal(pasted('林 結衣\tYui H.\n大野 拓海\t'),'林 結衣|Yui H.,大野 拓海','two columns without a heading');
assert.equal(pasted('林, 結衣\n大野 拓海'),'林, 結衣,大野 拓海','a comma alone is not a table');
console.log('PASS Markdown rosters, pasted names');
