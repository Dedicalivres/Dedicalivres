// Targeted event edits must not regenerate an author's editorial profile or other cards.
const fail = message => { throw new Error("STOP projection auteur : " + message); };
const groups = ["ongoing", "upcoming", "past"];
const empty = group => '<article class="empty-state"><p>Aucun événement ' + ({ongoing:"en cours",upcoming:"à venir",past:"passé"}[group]) + ' indiqué.</p></article>';
function parse(html) {
  const result = {}, ids = new Set();
  for (const group of groups) {
    const re = new RegExp('(<div id="author-events-' + group + '" class="events-grid">)([\\s\\S]*?)(</div>\\s*</section>)', 'g');
    const matches = [...html.matchAll(re)];
    if (matches.length !== 1) fail("section ambiguë : " + group);
    const m = matches[0], body = m[2], cards = [...body.matchAll(/<article class="event-card" data-event-id="([a-f0-9-]{36})">[\s\S]*?<\/article>/g)].map(x => ({id:x[1], html:x[0], group}));
    for (const card of cards) {
      if (ids.has(card.id)) fail("carte dupliquée : " + card.id);
      ids.add(card.id);
    }
    if ((cards.length ? cards.map(x=>x.html).join("\n") : empty(group)) !== body) fail("contenu de section inattendu : " + group);
    result[group]={cards,body,offset:m.index+m[1].length};
  }
  return result;
}
const outside = (html, sections) => Object.values(sections).sort((a,b)=>b.offset-a.offset)
  .reduce((text,s)=>text.slice(0,s.offset)+"<!--SEALED-AUTHOR-SECTION-->"+text.slice(s.offset+s.body.length),html);
const flatten = parsed => groups.flatMap(group=>parsed[group].cards);
export function projectSelectedAuthorEvents(previous,fresh,selected,canonicalMap) {
  if (!(selected instanceof Set) || !selected.size || [...selected].some(id=>!(/^[a-f0-9-]{36}$/).test(id))) fail("sélection invalide");
  const old=parse(previous), next=parse(fresh), oldCards=flatten(old), freshCards=flatten(next);
  const desired=freshCards.filter(c=>selected.has(c.id));
  const desiredMap=new Map(desired.map(c=>[c.id,c]));
  // A correction of an event is not permission to remove an existing author presence.
  for(const card of oldCards.filter(c=>selected.has(c.id))) if(!desiredMap.has(card.id)) fail("présence sélectionnée disparue");
  // Sealed event UUID and canonical are required for every inserted/replaced card.
  for(const card of desired) {
    const canonical=canonicalMap[card.id];
    if(!/^evenement\/[a-z0-9-]+\.html$/.test(canonical||"") || !card.html.includes('href="/'+canonical+'"')) fail("canonical sélectionné incohérent");
  }
  let updated=previous;
  for(const group of [...groups].reverse()) {
    const original=old[group], freshGroup=next[group].cards;
    const relevant=original.cards.some(c=>selected.has(c.id))||desired.some(c=>c.group===group);
    if(!relevant) continue;
    const remaining=original.cards.filter(c=>!selected.has(c.id));
    const rank=new Map(freshGroup.map((c,i)=>[c.id,i]));
    for(const card of desired.filter(c=>c.group===group)) {
      const index=remaining.findIndex(c=>rank.has(c.id)&&rank.get(c.id)>rank.get(card.id));
      remaining.splice(index<0?remaining.length:index,0,card);
    }
    const body=remaining.length?remaining.map(c=>c.html).join("\n"):empty(group);
    updated=updated.slice(0,original.offset)+body+updated.slice(original.offset+original.body.length);
  }
  const actual=parse(updated);
  if(outside(previous,old)!==outside(updated,actual)) fail("profil ou enveloppe modifiés");
  for(const group of groups) {
    const stable=p=>p[group].cards.filter(c=>!selected.has(c.id)).map(c=>c.html);
    if(JSON.stringify(stable(old))!==JSON.stringify(stable(actual))) fail("cartes tierces déplacées ou modifiées");
  }
  const expected=desired.map(c=>[c.id,c.group,c.html]).sort((a,b)=>a[0].localeCompare(b[0]));
  const got=flatten(actual).filter(c=>selected.has(c.id)).map(c=>[c.id,c.group,c.html]).sort((a,b)=>a[0].localeCompare(b[0]));
  if(JSON.stringify(got)!==JSON.stringify(expected)) fail("projection sélectionnée inexacte");
  return updated;
}
