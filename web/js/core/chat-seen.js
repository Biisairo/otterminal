const CHAT_SEEN_KEY='otter.chat.seen';

class ChatSeen extends Controller {
  constructor(app){
    super(app);
    this.loaded=new Set();
  }

  _all(){ return PrefStore.local.json(CHAT_SEEN_KEY,null)||{} }

  _write(roomId,m){
    const all=this._all(),out={};
    for(const r of this.app.chat._chatRooms()) if(r.joined&&all[r.id]) out[r.id]=all[r.id];
    out[roomId]={id:(m&&m.id)||'',at:(m&&m.at)||0};
    PrefStore.local.setJson(CHAT_SEEN_KEY,out);
  }

  mark(roomId){
    const m=this.app.chat._chatS().last(roomId),was=this._all()[roomId];
    if(m&&(!was||(was.id!==m.id&&m.at>=was.at))) this._write(roomId,m);
  }

  async _page(roomId,before){
    const r=await apiPost('/api/chat/history',before?{room:roomId,before}:{room:roomId});
    return r.ok?(r.data&&r.data.messages)||[]:null;
  }

  async catchUp(roomId){
    const chat=this.app.chat,s=chat._chatS(),again=this.loaded.has(roomId);
    const had=new Set(s.list(roomId).map(m=>m.id)),from=s.list(roomId)[0];
    let page=await this._page(roomId);
    if(!page) return false;
    let got=page;
    while(again&&from&&page.length&&got.length<CHAT_KEEP&&!had.has(page[0].id)&&page[0].at>from.at){
      page=await this._page(roomId,page[0].id);
      if(!page) return false;
      got=[...page,...got];
    }
    this.loaded.add(roomId);
    const waiting=s.unread(roomId);
    s.merge(roomId,got);
    this._count(roomId,waiting,again?had:null);
    chat.window._chatRepaint();
    chat.views?._chatViewsPaint(roomId);
    return true;
  }

  _count(roomId,waiting,had){
    const chat=this.app.chat,s=chat._chatS(),me=chat._chatMe();
    if(chat._chatShown(roomId)){ s.read(roomId); this.mark(roomId); return }
    const list=s.list(roomId),others=list.filter(m=>m.from!==(me&&me.id));
    let was=this._all()[roomId];
    if(!was){
      const first=waiting?others.at(-waiting):null;
      was=first?list[list.indexOf(first)-1]:list.at(-1);
      this._write(roomId,was);
    }
    const i=was?list.findIndex(m=>m.id===was.id):-1;
    const fresh=others.filter(m=>i>=0?list.indexOf(m)>i:m.at>((was&&was.at)||0));
    if(!fresh.length){ s.read(roomId); return }
    s.count(roomId,fresh.length);
    const wakes=fresh.filter(m=>chat._chatWakes(m));
    if(!wakes.length) return;
    s.alarm(roomId);
    const news=had?wakes.filter(m=>!had.has(m.id)).at(-1):null;
    if(news) this.app.attn?.claim?._attnAnnounceChat(news.id,()=>chat._chatBanner(news));
    this.app.render?.();
  }
}
