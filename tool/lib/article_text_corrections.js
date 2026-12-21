/** Corrections for literal replacement characters in one publisher page.
 * The surrounding German text determines these spellings. Unknown damage fails validation.
 */
const german = [
  ['B\uFFFDcher','Bücher'], ['enth\uFFFDlt','enthält'], ['Ungef\uFFFDhr','Ungefähr'],
  ['W\uFFFDre','Wäre'], ['Elisa\uFFFDs','Elisa’s'], ['Naaman\uFFFDs','Naaman’s'],
  ['h\uFFFDtte','hätte'], ['w\uFFFDre','wäre'], ['n\uFFFDchste','nächste'], ['f\uFFFDr','für'],
  ['Gehasi\uFFFDs','Gehasi’s'], ['k\uFFFDmmerte','kümmerte'],
  ['Glaubw\uFFFDrdigkeit','Glaubwürdigkeit'], ['l\uFFFDsst','lässt'],
  ['Maulbeerfeigenb\uFFFDume','Maulbeerfeigenbäume'], ['auserw\uFFFDhlt','auserwählt'],
  ['f\uFFFDrchtete','fürchtete'], ['gottesf\uFFFDrchtig','gottesfürchtig'], ['g\uFFFDtig','gütig'],
  ['t\uFFFDglichen','täglichen'], ['dem\uFFFDtig','demütig'], ['zuzuh\uFFFDren','zuzuhören'],
  ['\uFFFDberrein','überein'], ['\uFFFDber','über'], ['k\uFFFDnntest','könntest'], ['pl\uFFFDtzlich','plötzlich'],
  ['M\uFFFDnner','Männer'], ['Ausdr\uFFFDcke','Ausdrücke'], ['w\uFFFDrt','wärt'],
  ['\uFFFDthiopier','Äthiopier'], ['\uFFFDgypten','Ägypten'], ['herausgef\uFFFDhrt','herausgeführt'],
  ['Verst\uFFFDndnis','Verständnis'], ['w\uFFFDrde','würde'], ['auserw\uFFFDhlte','auserwählte'],
  ['w\uFFFDren','wären'], ['\uFFFDWir','„Wir'], ['Auserw\uFFFDhlten','Auserwählten'],
  ['Tats\uFFFDchlich','Tatsächlich'], ['Gl\uFFFDubige','Gläubige'], ['\uFFFDWeise','„Weise'],
  ['Welt\uFFFD','Welt“'], ['k\uFFFDnnen','können'], ['m\uFFFDgen','mögen'],
  ['\uFFFDBabylon\uFFFD','„Babylon“'], ['angeh\uFFFDrst','angehörst'],
  ['Fleischesl\uFFFDsten','Fleischeslüsten'], ['r\uFFFDhmen','rühmen'],
  ['L\uFFFDsten','Lüsten'], ['w\uFFFDhrend','während'], ['k\uFFFDmmert','kümmert'],
  ['gr\uFFFDsser','grösser'], ['\uFFFDgetrennten','„getrennten'],
  ['Versammlungen\uFFFD','Versammlungen“'], ['m\uFFFDssen','müssen'],
];
function correctArticleText(key, text) {
  if (key !== 'de/2006_01_21') return text;
  for (const [damaged, restored] of german) text = text.replaceAll(damaged, restored);
  return text;
}
module.exports = { correctArticleText };
