/**
 * Otterminal — Editor 창을 **열고 그 안에 무엇을 세우는가** (FE_MODULE_BOUNDARY_SRS FR-FMB-20).
 *
 * 창·문서·탐색기 트리의 생성 자리. 셋이 한 파일인 이유는 **여는 한 번**이 셋을
 * 함께 세우기 때문이다 — 창을 열면 문서 스토어가 서고 그 위에 트리가 붙는다.
 */
class EditorOpen extends Controller {
  // ── 탐색기 (FR-EDT-57~68) ──

  /**
   * 창별 탐색기 인스턴스. 렌더러의 마운트 자리가 이것을 부른다.
   *
   * **렌더러가 소유하지 않는다.** `_rLayout` 은 매 render 마다 `.ed-win` 을 지우고
   * 다시 만드는데, 트리를 거기서 만들면 SSE 한 번에 펼침·선택·스크롤이 사라진다
   * (FR-EDT-66). `fileEditors` 와 같은 규약이다 — 인스턴스는 app 이 쥐고 요소만
   * 옮겨 붙는다.
   */
  // ── 문서 (SLOT_VIEW_STATE_SRS 묶음 E / FR-SVS-50~55) ──

  /**
   * FR-SVS-50: 편집 중인 파일의 **문서는 하나**다. 내용(`EdBuffer`)과 dirty 는
   * 문서의 것이며 칸의 것이 아니다.
   *
   * 단위는 **파일 경로**다 (D-7) — 탭이 아니다. 같은 파일이 두 탭에 열릴 수 있는
   * 한, 탭 단위 문서는 한쪽 저장이 다른 쪽을 덮는 같은 손실을 다시 만든다.
   *
   * 슬롯이 생긴 뒤로 `FileEditor` 는 이미 칸마다 섰다 (`slotKey`). 그런데 내용과
   * dirty 를 그 뷰가 소유했으므로, 같은 파일을 두 칸에 열면 독립 편집기 둘이 같은
   * 파일을 각자 편집하고 한쪽 저장이 다른 쪽 저장에 덮였다.
   */
  edDoc(filePath){
    if(!this.app._edDocs) this.app._edDocs=new Map();
    let d=this.app._edDocs.get(filePath);
    if(!d){
      // `model` 은 첫 뷰가 내용을 받아 온 뒤에 채운다 — 문서의 자리를 먼저 잡아야
      // 두 번째 뷰가 "이미 누가 열어 두었다" 를 알 수 있다.
      // `dd` 는 변경 표시(EDITOR_DIRTY_DIFF_SRS)다. 문서의 것인 이유는 기준과
      // 계산이 문서 하나에 대한 것이기 때문이다 (FR-EDD-5·15 / D-4).
      // `stamp` 는 경합의 재료다 (EDITOR_EXTERNAL_CHANGE_SRS FR-EXC-11). 문서의
      // 것인 이유는 dirty·내용과 같다 — 두 칸이 같은 파일을 볼 때 한쪽이 저장하면
      // **양쪽의** 표식이 함께 새것이 되어야 다음 저장이 제 발에 걸리지 않는다.
      // REPO_FIX 03 §3A-5·3A-7: `gen` 은 디스크 내용을 문서에 넣을 때마다 +1,
      // `savedDoc` 은 저장 시점 내용(dirty 판정의 기준, FR-CMR-16), `encoding`·`bom`·
      // `decodable` 은 읽기가 준 판별이다. `loading`·`savePromise`·`saveQueued` 는
      // 겹친 로드·저장을 한 번으로 모은다.
      d={buf:null,bufSub:null,dirty:false,stamp:'',dd:null,views:new Set(),
        gen:0,savedDoc:null,encoding:'',bom:false,decodable:true,
        loading:null,savePromise:null,saveQueued:null};
      this.app._edDocs.set(filePath,d);
    }
    return d;
  }

  /**
   * REPO_FIX 03 §3A-7 (E-6): 탭의 dirty 는 **파생**이다. 편집기 탭은 그 파일 문서의
   * dirty(문서를 못 얻은 뷰는 그 뷰의 것), git Diff 탭은 그 창 패널의 Diff 뷰다.
   *
   *   이전 동작: `tab.dirty` 를 탭 레코드에 써서 워크스페이스로 영속했다 — 새로고침·
   *             다른 기기에서 가짜 ● 가 남았고, 활성 창의 탭만 갱신됐다
   *   새  동작: 매 렌더 파생 — 모든 창이 같은 답을 본다
   *   이유:     파생 상태를 원천으로 영속하면 원천과 어긋난다 (#45, N1)
   */
  tabDirty(win,tab){
    if(!tab) return false;
    if(tab.type===TAB_TYPE_EDITOR){
      const d=this.app._edDocs&&this.app._edDocs.get(tab.filePath);
      if(d) return !!d.dirty;
      const v=this.app.slot.editorAny(tab.id);
      return !!(v&&v._dirty);
    }
    if(tab.type===TAB_TYPE_GIT&&tab.root){
      return this.app.git.surfaces._gitViewDirty(tab.root,tab.gitView,false,tab.id);
    }
    return false;
  }

  // FR-SVS-55: 그 파일을 보는 칸이 하나도 남지 않으면 문서를 거둔다. 칸이 줄어도
  // 다른 칸이 보고 있으면 내용은 남는다 — 편집 중이던 것이 칸 정리로 사라지면
  // 그것이 결함이다.
  edDocDrop(filePath,view){
    const d=this.app._edDocs&&this.app._edDocs.get(filePath);
    if(!d) return;
    d.views.delete(view);
    if(d.views.size) return;
    // FR-EDD-16·55: 표시의 수명은 문서의 수명이다. 버퍼보다 **먼저** 걷는다.
    if(d.dd){d.dd.dispose();d.dd=null}
    if(d.bufSub){d.bufSub();d.bufSub=null}
    if(d.buf) d.buf.dispose();
    this.app._edDocs.delete(filePath);
  }

  /**
   * EDITOR_DIRTY_DIFF_SRS FR-EDD-5: 이 파일의 변경 표시. 문서마다 하나이므로
   * 같은 파일을 두 칸에서 열어도 기준 취득과 계산은 한 번이다 (NFR-EDD-2).
   *
   * cm 묶음(`file-editor-diff.js`)이 실리기 전이면 `null` 이다 — 편집기가 그 경우를 그대로
   * 지난다 (NFR-EDD-3, PERF 3.4.12.7).
   */
  edDirtyDiff(filePath){
    if(!Screens.ready('cm')) return null;
    const d=this.edDoc(filePath);
    if(!d.dd) d.dd=new EdDirtyDiff(this.app,filePath);
    return d.dd;
  }

  // FR-EDD-23b: 테마가 바뀌면 색을 다시 읽어 칠한다. 계기는 `FileEditor.applyTheme`
  // 하나이며 여기는 그것이 부르는 자리다.
  edDirtyDiffRepaint(){
    if(!this.app._edDocs) return;
    for(const d of this.app._edDocs.values()) if(d.dd) d.dd.recompute();
  }

  // ── 열어 둔 파일의 실시간 반영 (EDITOR_LIVE_RELOAD_SRS 묶음 P·R) ──

  /**
   * FR-ELR-11: **보이는 Editor 창에 탭이 있는 파일들.**
   *
   * 활성 탭만이 아니다 — 탭을 오갈 때의 `refresh()` 는 이미 있으므로(SRS §2.1)
   * 여기서 활성만 보면 그 계기를 되풀이할 뿐이고, 보태는 것이 없다.
   *
   * 사이드가 `Changes` 인 창도 든다 (FR-ELR-11b). `_edVisibleTrees` 의 Explorer
   * 게이트는 **탐색기의 사정**이지 열린 파일의 사정이 아니다 — 사이드를 바꿨다고
   * 보고 있는 파일이 낡아도 되는 것은 아니다.
   */
  /** PERF 3.5.3: 문서의 뷰가 있고 모두 잠들었는가. 생명주기가 없는 뷰(git Diff)는 깬 것으로 본다. */
  edDocAsleep(d){
    if(!d||!d.views||!d.views.size) return false;
    for(const v of d.views) if(v.asleep!==true) return false;
    return true;
  }

  _edVisibleDocPaths(){
    const seen=new Set();
    for(const s of (this.app.ws&&this.app.ws.windows)||[]){
      if(!s||!s.layout) continue;
      // FR-ELR-11a: 보이지 않는 창은 묻지 않는다 (FR-STAT-17). 돌아오면 그 틱의
      // 첫 회차가 낡음을 갚는다 (`visiblePoll` 의 복귀 갱신).
      if(!this.app.slot.windowVisible(s.id)) continue;
      for(const n of panesOf(s.layout)) for(const tab of (n.tabs||[])){
        // PERF 3.5.3 (FR-SPA-3): 모든 뷰가 잠든 문서는 묻지 않는다 — 첫 뷰가 깨면 한 번 묻는다(`ui/editor-view-life.js`).
        if(tab&&tab.type===TAB_TYPE_EDITOR&&tab.filePath&&!this.edDocAsleep(this.app._edDocs&&this.app._edDocs.get(tab.filePath)))
          seen.add(tab.filePath);
        // REPO_FIX 05 §3A-3: git Diff 탭의 작업 트리 쪽도 편집기 문서다 — 바깥 변경은
        // 문서 refresh 가 나른다(03). 빼면 Diff 만 연 파일이 낡는다.
        if(tab&&tab.type===TAB_TYPE_GIT&&tab.gitView==='diff')
          for(const p of this.app.git.surfaces._gitDiffDocPaths(tab.root)) seen.add(p);
      }
    }
    return seen;
  }

  /**
   * FR-ELR-11~13·20: 지금 물어야 할 파일들.
   *
   * 거르는 셋에는 각각 이유가 있다.
   *
   *   `dirty`   물어도 할 일이 없다 (FR-EXC-3 — 편집본은 놔둔다)
   *   `!buf`    넣을 자리가 없다 (로딩 중·이진·이미지·상한 초과)
   *   `!stamp`  견줄 기준이 없다. 표식을 주지 않는 옛 서버에서 열린 문서다
   */
  _edLiveDocs(){
    if(!this.app._edDocs||!this.app._edDocs.size) return [];
    const seen=this._edVisibleDocPaths();
    const out=[];
    for(const [path,d] of this.app._edDocs){
      if(!d||d.dirty||!d.buf||!d.stamp) continue;
      if(!seen.has(path)) continue;
      out.push(path);
    }
    // FR-ELR-6: 서버의 상한으로 먼저 자른다. 넘겨 보내면 요청 전체가
    // 거절되므로 관측이 통째로 멎는다 — 일부만 보는 편이 낫다 (FR-FSL-5 와 같다).
    return capToServer(out,serverMeta.fileStampsMax);
  }

  /**
   * FR-ELR-10·21: 열어 둔 파일들이 바뀌었는지 **한 번에** 묻고, 달라진 것만 다시
   * 읽는다.
   *
   * 요청 수가 열린 탭의 수가 아니라 **변경의 수**에 비례한다 — 아무것도 바뀌지
   * 않은 회차에는 이 요청 하나가 전부다 (`pollStamp` 와 같은 형태이며 같은 근거).
   *
   * 새 타이머를 만들지 않는다 (FR-ELR-10). 주기 틱은 없고(이슈 1.14) 맞추기(`_edTick`)는
   * 사건마다 한 번이다. 그 맞추기는 `edStampTick` 이 겹 스탬프와 한 요청에 묶는다
   * (FR-OPT-4-2) — 이 함수는 파일만 묻는 같은 모양이다.
   */
  async edPollDocStamps(){
    const paths=this._edDocStampsBegin();
    if(!paths) return;
    const r=await apiPost(FS_STAMPS_API,{trees:[],paths});
    this._edDocStampsEnd(paths,r);
  }

  // 물을 파일이 있으면 그 목록을 내고 busy 를 쥔다. 없으면 null.
  _edDocStampsBegin(){
    if(this._edStampsOff||this._edStampsBusy) return null;
    const paths=this._edLiveDocs();
    if(!paths.length) return null;
    this._edStampsBusy=true;
    return paths;
  }

  _edDocStampsEnd(paths,r){
    this._edStampsBusy=false;
    // FR-ELR-15: 전송 실패는 판정이 아니다 — 다음 회차에 다시 묻는다.
    if(r.status===0) return;
    // 4xx 는 "이 서버로는 물을 수 없다" 는 답이다. 종단이 아예 없는 옛 서버도
    // 여기로 온다(404) — 굳히지 않으면 주기마다 404 를 부른다. 5xx 는 서버 쪽
    // 사정이므로 굳히지 않는다 (FR-FSL-12 와 같은 관례).
    if(!r.ok){
      if(r.status>=400&&r.status<500) this._edStampsOff=true;
      return;
    }
    const st=r.data&&r.data.paths;
    if(!st||typeof st!=='object') return;
    for(const p of paths){
      const now=st[p];
      // FR-ELR-22: 응답에서 **빠진** 경로는 재읽기를 촉발하지 않는다. 빠짐은
      // "없다·볼 수 없다" 이고, 밖에서 지워진 파일의 탭은 그대로 둔다
      // (FR-EXC-10·10b).
      if(typeof now!=='string') continue;
      const d=this.app._edDocs&&this.app._edDocs.get(p);
      // 물은 시점과 답이 온 시점 사이에 사용자가 한 글자 칠 수 있다 (FR-ELR-23).
      if(!d||d.dirty||!d.stamp||d.stamp===now) continue;
      // REPO_FIX 03 E-7.1: 뷰가 아니라 **문서**의 refresh — 첫 뷰가 무엇이든 소스가
      // 갱신되고 모든 뷰가 알림을 받는다. 시선은 칸마다 지켜진다 (FR-ELR-30).
      this.app.editor.doc.edDocRefresh(p);
    }
  }

  /**
   * OPTIMIZE_REFACTOR_SRS FR-OPT-4-2 (IPC-8): 겹 스탬프와 파일 표식을 **요청 하나**로
   * 묻는다.
   *
   *   이전 동작: 틱마다 보이는 루트당 `/api/fs/stamp` 하나 + `/api/file/stamps` 하나
   *   새  동작: `/api/fs/stamps` 하나
   *   이유:     같은 틱의 같은 물음이다 (FR-FSL-7 · FR-ELR-10)
   *
   * @param {FileTreeStore[]} stores 이 틱에 볼 관측들
   */
  async edStampTick(stores){
    const trees=[],owners=[];
    for(const st of stores){
      const q=st.stampBegin();
      if(q){trees.push(q);owners.push(st)}
    }
    const paths=this._edDocStampsBegin();
    if(!trees.length&&!paths) return;
    const r=await apiPost(FS_STAMPS_API,{trees,paths:paths||[]});
    if(paths) this._edDocStampsEnd(paths,r);
    await Promise.all(owners.map((st,i)=>st.stampEnd(trees[i].dirs,r)));
  }

  /**
   * OPTIMIZE_REFACTOR_SRS FR-OPT-4-1 (IPC-8 · FEC-12): **탐색기도 `git_changed` 를 듣는다.**
   *
   *   이전 동작: 방송을 듣는 것은 Git 관측기뿐이었다. 탐색기의 색은 다음 3초 틱까지
   *             몰랐고, 그 틱은 변화가 없어도 status 전량을 받았다
   *   새  동작: 방송이 가리키는 저장소를 보는 탐색기가 곧바로 묻는다. 주기 status 는
   *             안전망(`gitStatusInterval`)으로 내렸다 — 이슈 1.14·1.15 뒤로는 그 안전망도 없다.
   *             변화는 채널 `git:<root>` 토픽이 알린다
   *   이유:     서버는 이미 안다 (GIT_PUSH_OBSERVE_SRS)
   *
   * 판정은 Git 관측기와 같다 — 요청한 루트 또는 서버가 푼 저장소 루트가 방송의 것과
   * 같고, 이미 받은 mark 가 아니어야 한다 (FR-GPO-22). 스탬프도 같은 계기에 묻는다 —
   * 색과 목록은 한 틱에 움직인다 (FR-FSL-7).
   */
  _edOnGitChanged(repo,mark){
    const hit=new Map();
    for(const tree of this._edVisibleTrees()){
      const st=tree.store;
      if(!st||hit.has(st)) continue;
      if(st.root!==repo&&st.gitRepo!==repo) continue;
      if(mark&&st.gitMark===mark) continue;
      hit.set(st,tree);
    }
    if(!hit.size) return;
    // `now` 가 캐시를 넘는다 — 방송 전의 관측을 나눠 받지 않는다.
    for(const tree of hit.values()) tree.loader.pollGit({now:true});
    this.edStampTick([...hit.keys()]);
  }

  /**
   * FR-SVS-20: 탐색기의 **관측**은 루트마다 하나다. 창이 아니라 루트가 단위인
   * 이유는 두 Editor 창이 같은 루트를 볼 때 요청이 두 벌이 될 이유가 없기
   * 때문이다 (D-5). 마지막 뷰가 떠날 때 store 가 스스로 이 맵에서 빠진다.
   */
  edStore(root){
    // PERF 3.4.7: 관측·시선은 `editor` 묶음이다. 부르는 쪽(탐색기·`_rSide`)이 먼저 묻지만 여기서도 막는다.
    if(!Screens.ready('editor')) return null;
    if(!this.app.edStores) this.app.edStores=new Map();
    let st=this.app.edStores.get(root);
    if(!st){st=new FileTreeStore(this.app,root);this.app.edStores.set(root,st)}
    return st;
  }

  /**
   * FR-SVS-21·24: 탐색기의 **시선**은 칸마다 하나다. 키가 `slotKey` 를 지나므로
   * 칸 0 의 키는 창 id **그대로**다 (FR-WSL-75 와 같은 이유).
   *
   * 두 칸이 같은 Editor 창을 볼 때 예전에는 `mount()` 가 같은 요소를 돌려주어
   * 뒤에 그린 칸이 앞 칸에서 탐색기를 **떼어 갔다** — 앞 칸의 탐색기 자리가 비는
   * 것이 접수된 결함의 절반이었다.
   */
  edTree(root){
    if(!Screens.ready('editor')||!root) return null;
    if(!this.app._edTrees) this.app._edTrees=new Map();
    this.app.editor.sync._edReapTrees();
    let tree=this.app._edTrees.get(root);
    if(!tree){tree=new FileTree(this.app,root);this.app._edTrees.set(root,tree)}
    if(this._edReveal&&this._edReveal.has(root)){
      const want=this._edReveal.get(root);
      this._edReveal.delete(root);
      if(tree.selector) tree.selector.revealPath(want);
    }
    if(this._edLastActive!==root){this._edLastActive=root;tree.loader.pollGit({now:true});tree.loader.pollStamp()}
    return tree;
  }

  edSelTree(){
    return (this.app._edTrees&&this.app._edTrees.get(this.app.editor.repoSel()))||null;
  }

  edActiveTree(){
    return this.app.layout.tabOps.sbShows(EXPLORER_TAB_ID)?this.edSelTree():null;
  }

  /**
   * SLOT_VIEW_STATE_SRS FR-SVS-39b: **화면에 있는 탐색기 전부.**
   *
   * `edActiveTree` 는 활성 창의 것 하나를 준다. 그것으로 폴링하면 칸 둘에 Editor
   * 창을 놓았을 때 서 있지 않은 쪽이 멎는다 — Git 쪽과 같은 결함이며 같은 근거로
   * 고친다 (FR-SVS-36).
   *
   * 요청이 늘지 않는 이유는 관측이 **루트마다** 하나이고 캐시 TTL·single-flight 가
   * 그 위에 있기 때문이다 (FR-EDT-77) — 두 칸이 같은 루트를 보아도 git 실행은
   * 한 번이다.
   */
  /**
   * `12-func-ui.md FUI-11`: 그 루트를 보는 **다른 탐색기**에게 다시 읽으라고 한다.
   *
   * 루트를 건너는 이동에서 출발 트리는 남의 인스턴스다 — 옮긴 트리의 `_after`
   * 로는 닿지 않고, 닿지 않으면 그쪽 화면에 **없는 파일이 남는다.**
   *
   * 같은 루트를 보는 트리가 여럿일 수 있다 (칸마다 하나, FR-SVS-42) — 전부 돈다.
   * 화면에 없는 트리도 돈다: 돌아왔을 때 낡아 있으면 안 되고, `load` 는 그
   * 트리가 이미 그 폴더를 펼쳐 두었을 때만 요청을 낸다.
   */
  edRefreshTreesFor(root,dir){
    if(!this.app._edTrees||!root||!dir) return;
    for(const tree of this.app._edTrees.values()){
      if(!tree||tree.root!==root) continue;
      tree.loader.load(dir);
    }
  }

  _edVisibleTrees(){
    const tree=this.edActiveTree();
    return tree?[tree]:[];
  }
}
