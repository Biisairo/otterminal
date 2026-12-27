/**
 * 채팅 화면의 상수 (ISSUE_TREE_CHAT_SRS §3.2). `[chat]` 지연 묶음의 맨 앞이다.
 */

/** 같은 보낸 이의 글을 한 묶음에 잇는 최대 간격 (§10 A-4). */
const CHAT_GROUP_GAP_MS=5*60*MS_PER_SEC;

/** 에이전트 색의 칸 수 — `deriveChatColors` 가 세우는 `--chat-a0`~`--chat-a4` 다 (FR-CUX-10). */
const CHAT_AGENT_COLORS=5;

/** 알림 단계 off (데몬 `NOTIFY_OFF`). all·called 는 부팅의 chat-controller.js 에 있다. */
const CHAT_NOTIFY_OFF='off';

const CHAT_IMAGE_MAX=4;
const CHAT_IMAGE_MIMES=Object.freeze(['image/png','image/jpeg','image/webp','image/gif']);
const CHAT_IMAGE_PATH='/api/chat/image';
const CHAT_THUMB_PX=8;
const CHAT_THUMB_MAX=512;

const CHAT_HISTORY_PAGE=50;
const CHAT_OLDER_EDGE_PX=48;
const CHAT_END_PX=4;
const CHAT_QUOTE_CHARS=80;
const CHAT_QUOTE_GONE=Object.freeze({gone:true});
const CHAT_DRAFT_KEY='otter.chat.draft';

const TIP_CHAT_REPLY=t('chat.tip_reply');
const TIP_CHAT_REPLY_CANCEL=t('chat.tip_reply_cancel');
const TIP_CHAT_COPY=t('chat.tip_copy');
const TIP_CHAT_FRESH=t('chat.tip_fresh');
const TIP_CHAT_ATTACH=t('chat.tip_attach');
const TIP_CHAT_SEND=t('chat.tip_send');
const TIP_CHAT_JOIN=t('chat.tip_join');
const TIP_CHAT_IMG_REMOVE=t('chat.tip_img_remove');
const TIP_CHAT_NOTIFY=t('chat.tip_notify');
const TIP_CHAT_PEOPLE=t('chat.tip_people');
const TIP_CHAT_PEOPLE_CLOSE=t('chat.tip_people_close');
