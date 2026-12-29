'use strict';
// Rules used on more than one side: in the Meet page, in the worker and in the notebook. Loaded first on each.

// Words of Meet's own controls that the screen reading once took for names (0.9.8: 「ズームイン」, the zoom
// button of a shared screen; 0.9.13: 「新しいウィンドウで開く」, its tooltip). The screen reading skips them
// (meet-people.js), and merge.js leaves them out of records saved before that.
const uiText=/^(?:ズームイン|ズームアウト|拡大|縮小|全画面(?:表示)?(?:を終了)?|フルスクリーン|画面に合わせる|元のサイズ|固定を解除|固定する|ピン留め|レイアウトを変更|表示を切り替え|字幕|発表中|プレゼンテーション(?:中)?|zoom in|zoom out|reset zoom|full ?screen|exit full ?screen|fit to (?:screen|frame)|change layout|presenting|captions|(?:新しい|別の)(?:ウィンドウ|ウインドウ|タブ)(?:で|に)(?:開く|表示)|ピクチャー?[\s・-]*イン[\s・-]*ピクチャー?(?:で開く)?|open (?:in )?(?:a )?new (?:window|tab)|pop ?out|picture[- ]in[- ]picture)$/i;
// Material icon ligatures (keep_outline, frame_person, mic_off …) are text to a program.
const iconWord=/^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;
// Names as they are compared: without spaces and differences of width or case.
const squashName=v=>String(v||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
// The code of the meeting this page shows.
const meetingCode=()=>location.pathname.match(/[a-z]{3}-[a-z]{4}-[a-z]{3}/i)?.[0]||location.pathname.slice(1)||'Meet';
// Whether a sample of the screen (full, expected) or the network (number of people) has everyone in the call.
const everyoneSeen=(sample,net)=>!!sample.full||net>0&&(!sample.expected||net>=sample.expected);

if(typeof module!=='undefined')module.exports={uiText,iconWord,squashName};
