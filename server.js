const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

const PORT = process.env.PORT || 3000;

// ===== 150 Arabic Codenames Words (matches games_bot.js) =====
const CODENAMES_WORDS = [
  'قمر', 'سيف', 'نهر', 'جبل', 'مفتاح', 'ساعة', 'تاج', 'نار', 'ثلج', 'بركان',
  'خريطة', 'كنز', 'أسد', 'صقر', 'قصر', 'غابة', 'مرآة', 'ظل', 'شراع', 'لؤلؤ',
  'صحراء', 'نجم', 'برق', 'مطر', 'ريح', 'بحر', 'سفينة', 'قلعة', 'طائر', 'ذهب',
  'فضة', 'حديد', 'زجاج', 'خشب', 'ورق', 'كتاب', 'قلم', 'حبر', 'رسالة', 'ختم',
  'باب', 'جسر', 'نفق', 'برج', 'سوق', 'مدرسة', 'مستشفى', 'ملعب', 'حديقة', 'جزيرة',
  'كهف', 'وادي', 'شلال', 'سحاب', 'قوس', 'سهم', 'درع', 'خوذة', 'تاجر', 'ملك',
  'فارس', 'جندي', 'حارس', 'لص', 'طبيب', 'مهندس', 'طباخ', 'رائد', 'قبطان', 'سائق',
  'قطار', 'طائرة', 'صاروخ', 'قارب', 'غواصة', 'سيارة', 'دراجة', 'عجلة', 'محرك', 'جناح',
  'ذيل', 'مخلب', 'ناب', 'ريش', 'شوكة', 'سكين', 'ملعقة', 'كوب', 'طبق', 'قدر',
  'فرن', 'خبز', 'عسل', 'ملح', 'سكر', 'قهوة', 'شاي', 'تفاح', 'تمر', 'رمان',
  'زيتون', 'نخلة', 'وردة', 'عطر', 'شمعة', 'فانوس', 'مصباح', 'كهرباء', 'بطارية', 'هاتف',
  'حاسوب', 'كاميرا', 'راديو', 'تلفاز', 'قناع', 'خيمة', 'سجادة', 'وسادة', 'ستارة', 'لوحة',
  'تمثال', 'عملة', 'جوهرة', 'خاتم', 'قلادة', 'حزام', 'معطف', 'حذاء', 'قبعة', 'نظارة',
  'مظلة', 'حبل', 'شبكة', 'مرساة', 'بوصلة', 'تلسكوب', 'عدسة', 'خيط', 'إبرة', 'مقص',
  'طبل', 'ناي', 'عود', 'جرس', 'صافرة', 'علم', 'شعار', 'كرة', 'مرمى', 'صندوق',
];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sanitizeRoom(raw) {
  return String(raw || 'SL-1000')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 20) || 'SL-1000';
}

function sanitizeName(raw) {
  const n = String(raw || '').trim().slice(0, 24);
  return n || 'عضو';
}

// ===== In-Memory Rooms =====
const cnRooms = new Map();
const mafiaRooms = new Map();

// Clean up idle rooms older than 2 hours
setInterval(() => {
  const now = Date.now();
  const MAX_IDLE = 2 * 60 * 60 * 1000;
  for (const [id, r] of cnRooms) {
    if (now - r.updatedAt > MAX_IDLE) cnRooms.delete(id);
  }
  for (const [id, r] of mafiaRooms) {
    if (now - r.updatedAt > MAX_IDLE) mafiaRooms.delete(id);
  }
}, 10 * 60 * 1000);

// ===== Express Routes =====
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => res.json({ ok: true }));
app.get('/codenames', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/mafia', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// ===== Codenames Helpers =====
function getOrCreateCnRoom(roomId) {
  if (!cnRooms.has(roomId)) {
    const words = shuffle(CODENAMES_WORDS).slice(0, 25);
    const teams = shuffle([
      ...Array(9).fill('red'),
      ...Array(8).fill('blue'),
      ...Array(7).fill('neutral'),
      'bomb',
    ]);
    cnRooms.set(roomId, {
      roomId,
      phase: 'lobby', // lobby | play
      hostId: null,
      seats: {
        redLeader: null, // { id, name }
        redAgent: null,
        blueLeader: null,
        blueAgent: null,
      },
      cards: words.map((word, idx) => ({ id: idx, word, team: teams[idx], revealed: false })),
      turn: 'red',
      clue: null, // { team, word, count }
      clueRemaining: null,
      gameOver: false,
      winner: null,
      lastEvent: 'بدأت الغرفة — كل دور لشخص واحد فقط.',
      updatedAt: Date.now(),
    });
  }
  return cnRooms.get(roomId);
}

function getCnRoleForSocket(room, socketId) {
  for (const role of ['redLeader', 'redAgent', 'blueLeader', 'blueAgent']) {
    if (room.seats[role] && room.seats[role].id === socketId) return role;
  }
  return null;
}

function emitCnState(room) {
  room.updatedAt = Date.now();
  const redLeft = room.cards.filter((c) => c.team === 'red' && !c.revealed).length;
  const blueLeft = room.cards.filter((c) => c.team === 'blue' && !c.revealed).length;
  const socketsInRoom = io.sockets.adapter.rooms.get(`cn:${room.roomId}`);
  if (!socketsInRoom) return;

  for (const sid of socketsInRoom) {
    const sock = io.sockets.sockets.get(sid);
    if (!sock) continue;
    const myRole = getCnRoleForSocket(room, sid);
    const canSeeKeys = room.gameOver || myRole === 'redLeader' || myRole === 'blueLeader';

    // Strict zero-spoiler payload: hidden team colors NEVER leave the server to operatives!
    const safeCards = room.cards.map((c) => ({
      id: c.id,
      word: c.word,
      revealed: c.revealed,
      team: c.revealed || canSeeKeys ? c.team : null,
    }));

    sock.emit('cn:state', {
      roomId: room.roomId,
      phase: room.phase,
      seats: {
        redLeader: room.seats.redLeader ? room.seats.redLeader.name : null,
        redAgent: room.seats.redAgent ? room.seats.redAgent.name : null,
        blueLeader: room.seats.blueLeader ? room.seats.blueLeader.name : null,
        blueAgent: room.seats.blueAgent ? room.seats.blueAgent.name : null,
      },
      myRole,
      canSeeKeys,
      cards: safeCards,
      turn: room.turn,
      redLeft,
      blueLeft,
      clue: room.clue,
      clueRemaining: room.clueRemaining,
      gameOver: room.gameOver,
      winner: room.winner,
      lastEvent: room.lastEvent,
      isHost: room.hostId === sid,
    });
  }
}

// ===== Mafia Helpers =====
function getOrCreateMafiaRoom(roomId) {
  if (!mafiaRooms.has(roomId)) {
    mafiaRooms.set(roomId, {
      roomId,
      phase: 'setup', // setup | night | day | over
      round: 1,
      hostId: null,
      players: [], // { id, name, role, alive, shaibChecksLeft, inspectMsg }
      nightKillVotes: {}, // killerId -> targetId
      nightSaveTarget: null,
      dayVotes: {}, // voterId -> targetId | 'skip'
      winner: null,
      lastNotice: '',
      timerEnd: null,
      updatedAt: Date.now(),
    });
  }
  return mafiaRooms.get(roomId);
}

function checkMafiaWin(room) {
  const aliveKillers = room.players.filter((p) => p.alive && p.role === 'killer').length;
  const aliveOthers = room.players.filter((p) => p.alive && p.role !== 'killer').length;
  if (aliveKillers === 0) {
    room.phase = 'over';
    room.winner = 'citizens';
    room.lastNotice = '🎉 فاز المواطنون!';
    return true;
  }
  if (aliveKillers >= aliveOthers) {
    room.phase = 'over';
    room.winner = 'killers';
    room.lastNotice = '🔪 فاز القتلة!';
    return true;
  }
  return false;
}

function tryResolveNight(room) {
  const aliveKillers = room.players.filter((p) => p.alive && p.role === 'killer');
  const aliveDoc = room.players.find((p) => p.alive && p.role === 'doctor');

  // Wait until at least one killer picked (or all killers picked)
  const killCount = Object.keys(room.nightKillVotes).length;
  if (killCount < aliveKillers.length) return false;
  // Wait until doctor picks if doctor is alive
  if (aliveDoc && !room.nightSaveTarget) return false;

  // Pick majority kill target (fallback first)
  const tally = {};
  for (const tid of Object.values(room.nightKillVotes)) {
    tally[tid] = (tally[tid] || 0) + 1;
  }
  const targetId = Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
  const victim = room.players.find((p) => p.id === targetId);

  if (victim) {
    if (room.nightSaveTarget === targetId) {
      room.lastNotice = `🩺 أنقذ الطبيب (${victim.name}) في آخر لحظة! لم يخرج أحد الليلة.`;
    } else {
      victim.alive = false;
      // NEVER reveal eliminated player's role!
      room.lastNotice = `☠️ في الصباح تم العثور على (${victim.name}) خارج اللعبة!`;
    }
  }

  room.nightKillVotes = {};
  room.nightSaveTarget = null;
  if (!checkMafiaWin(room)) {
    room.phase = 'day';
    room.dayVotes = {};
    room.timerEnd = Date.now() + 60 * 1000;
  }
  return true;
}

function tryResolveDayVote(room) {
  const alive = room.players.filter((p) => p.alive);
  if (Object.keys(room.dayVotes).length < alive.length) return false;

  const tally = {};
  for (const v of Object.values(room.dayVotes)) {
    tally[v] = (tally[v] || 0) + 1;
  }
  const sorted = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  const topChoice = sorted[0]?.[0];

  if (!topChoice || topChoice === 'skip' || (sorted.length > 1 && sorted[0][1] === sorted[1][1])) {
    room.lastNotice = `⏭️ انتهى التصويت بالتعادل أو التخطي في النهار ${room.round}.`;
  } else {
    const target = room.players.find((p) => p.id === topChoice);
    if (target) {
      target.alive = false;
      // NEVER reveal eliminated player's role!
      room.lastNotice = `⚖️ صوّت اللاعبون لطرد (${target.name})!`;
    }
  }

  room.dayVotes = {};
  room.timerEnd = null;
  if (!checkMafiaWin(room)) {
    room.round += 1;
    room.phase = 'night';
  }
  return true;
}

function emitMafiaState(room) {
  room.updatedAt = Date.now();
  const socketsInRoom = io.sockets.adapter.rooms.get(`mafia:${room.roomId}`);
  if (!socketsInRoom) return;

  for (const sid of socketsInRoom) {
    const sock = io.sockets.sockets.get(sid);
    if (!sock) continue;
    const me = room.players.find((p) => p.id === sid) || null;
    const showAllRoles = room.phase === 'over';

    // Strict zero-spoiler payload: roles are only sent to the owner until game over!
    const safePlayers = room.players.map((p) => ({
      id: p.id,
      name: p.name,
      alive: p.alive,
      role: showAllRoles ? p.role : null,
      hasVoted: room.phase === 'day' && Boolean(room.dayVotes[p.id]),
    }));

    sock.emit('mafia:state', {
      roomId: room.roomId,
      phase: room.phase,
      round: room.round,
      isHost: room.hostId === sid,
      me: me
        ? {
            id: me.id,
            name: me.name,
            alive: me.alive,
            role: me.role,
            // Shaib checks ONLY sent to the Shaib himself!
            shaibChecksLeft: me.role === 'shaib' ? me.shaibChecksLeft : null,
            inspectMsg: me.role === 'shaib' ? me.inspectMsg : null,
            hasPickedNight:
              (me.role === 'killer' && Boolean(room.nightKillVotes[me.id])) ||
              (me.role === 'doctor' && Boolean(room.nightSaveTarget)),
            hasVoted: Boolean(room.dayVotes[me.id]),
          }
        : null,
      players: safePlayers,
      winner: room.winner,
      lastNotice: room.lastNotice,
      timerEnd: room.timerEnd,
    });
  }
}

// ===== Socket.IO Handlers =====
io.on('connection', (socket) => {
  let activeCnRoom = null;
  let activeMafiaRoom = null;
  let playerName = 'عضو';

  // --- CODENAMES ---
  socket.on('cn:join', ({ roomId, name }) => {
    const rid = sanitizeRoom(roomId);
    playerName = sanitizeName(name);
    activeCnRoom = rid;
    socket.join(`cn:${rid}`);
    const room = getOrCreateCnRoom(rid);
    if (!room.hostId) room.hostId = socket.id;
    emitCnState(room);
  });

  socket.on('cn:pickSeat', ({ role }) => {
    if (!activeCnRoom) return;
    const room = cnRooms.get(activeCnRoom);
    if (!room || room.phase !== 'lobby') return;
    if (!['redLeader', 'redAgent', 'blueLeader', 'blueAgent'].includes(role)) return;

    // STRICT 1-person lock: cannot steal an occupied seat!
    if (room.seats[role] && room.seats[role].id !== socket.id) {
      socket.emit('app:toast', '🔒 هذي الخانة محجوزة للاعب آخر');
      return;
    }
    // Remove player from previous seat
    for (const r of ['redLeader', 'redAgent', 'blueLeader', 'blueAgent']) {
      if (room.seats[r] && room.seats[r].id === socket.id) room.seats[r] = null;
    }
    room.seats[role] = { id: socket.id, name: playerName };
    emitCnState(room);
  });

  socket.on('cn:start', () => {
    if (!activeCnRoom) return;
    const room = cnRooms.get(activeCnRoom);
    if (!room || room.phase !== 'lobby') return;
    if (!room.seats.redLeader || !room.seats.blueLeader) {
      socket.emit('app:toast', 'لازم يكون فيه قائد للأحمر وقائد للأزرق');
      return;
    }
    room.phase = 'play';
    room.lastEvent = 'بدأت الجولة — 🔴 دور الفريق الأحمر (9 بطاقات).';
    emitCnState(room);
  });

  socket.on('cn:clue', ({ word, count }) => {
    if (!activeCnRoom) return;
    const room = cnRooms.get(activeCnRoom);
    if (!room || room.phase !== 'play' || room.gameOver) return;
    const myRole = getCnRoleForSocket(room, socket.id);
    const expectedLeader = room.turn === 'red' ? 'redLeader' : 'blueLeader';
    if (myRole !== expectedLeader) return;

    const cleanWord = String(word || '').trim().slice(0, 20);
    const cleanCount = Math.min(9, Math.max(1, Number(count) || 1));
    if (!cleanWord) return;
    room.clue = { team: room.turn, word: cleanWord, count: cleanCount };
    room.clueRemaining = cleanCount + 1;
    room.lastEvent = `تلميح ${room.turn === 'red' ? 'الأحمر' : 'الأزرق'}: ${cleanWord} (${cleanCount})`;
    emitCnState(room);
  });

  socket.on('cn:flip', ({ cardId }) => {
    if (!activeCnRoom) return;
    const room = cnRooms.get(activeCnRoom);
    if (!room || room.phase !== 'play' || room.gameOver) return;
    const myRole = getCnRoleForSocket(room, socket.id);
    const expectedAgent = room.turn === 'red' ? 'redAgent' : 'blueAgent';
    if (myRole !== expectedAgent) {
      socket.emit('app:toast', 'فقط عضو الفريق صاحب الدور يقدر يكشف البطاقة');
      return;
    }
    const card = room.cards[cardId];
    if (!card || card.revealed) return;
    card.revealed = true;

    const teamName = room.turn === 'red' ? 'الأحمر' : 'الأزرق';
    if (card.team === 'bomb') {
      room.gameOver = true;
      room.winner = room.turn === 'red' ? 'blue' : 'red';
      room.lastEvent = `💀 القاتل! كشف ${teamName} بطاقة (${card.word}) وخسر فوراً.`;
    } else if (card.team === 'neutral') {
      room.lastEvent = `⚪ (${card.word}) مواطن محايد — انتقل الدور تلقائياً.`;
      room.turn = room.turn === 'red' ? 'blue' : 'red';
      room.clueRemaining = null;
    } else if (card.team === room.turn) {
      room.lastEvent = `✅ كفو! كشف ${teamName} بطاقته (${card.word}).`;
      if (room.clueRemaining !== null) {
        room.clueRemaining -= 1;
        if (room.clueRemaining <= 0) {
          room.clueRemaining = null;
          room.turn = room.turn === 'red' ? 'blue' : 'red';
          room.lastEvent += ` وانتقل الدور تلقائياً إلى ${room.turn === 'red' ? 'الأحمر' : 'الأزرق'}.`;
        }
      }
    } else {
      room.lastEvent = `⚠️ كشف ${teamName} بطاقة الخصم (${card.word}) وانتقل الدور.`;
      room.turn = room.turn === 'red' ? 'blue' : 'red';
      room.clueRemaining = null;
    }

    if (!room.gameOver) {
      const redLeft = room.cards.filter((c) => c.team === 'red' && !c.revealed).length;
      const blueLeft = room.cards.filter((c) => c.team === 'blue' && !c.revealed).length;
      if (redLeft === 0) { room.gameOver = true; room.winner = 'red'; room.lastEvent = '🏆 فاز الفريق الأحمر!'; }
      else if (blueLeft === 0) { room.gameOver = true; room.winner = 'blue'; room.lastEvent = '🏆 فاز الفريق الأزرق!'; }
    }
    emitCnState(room);
  });

  // --- MAFIA ---
  socket.on('mafia:join', ({ roomId, name }) => {
    const rid = sanitizeRoom(roomId);
    playerName = sanitizeName(name);
    activeMafiaRoom = rid;
    socket.join(`mafia:${rid}`);
    const room = getOrCreateMafiaRoom(rid);
    if (!room.hostId) room.hostId = socket.id;

    if (room.phase === 'setup' && !room.players.some((p) => p.id === socket.id)) {
      room.players.push({
        id: socket.id,
        name: playerName,
        role: 'citizen',
        alive: true,
        shaibChecksLeft: 3,
        inspectMsg: null,
      });
    }
    emitMafiaState(room);
  });

  socket.on('mafia:start', () => {
    if (!activeMafiaRoom) return;
    const room = mafiaRooms.get(activeMafiaRoom);
    if (!room || room.phase !== 'setup') return;
    if (room.players.length < 4) {
      socket.emit('app:toast', 'تحتاج 4 لاعبين على الأقل للبدء');
      return;
    }
    const count = room.players.length;
    const killersCount = count >= 9 ? 2 : 1;
    const roles = [];
    for (let i = 0; i < killersCount; i++) roles.push('killer');
    roles.push('shaib');
    if (count >= 5) roles.push('doctor');
    while (roles.length < count) roles.push('citizen');

    const shuffled = shuffle(roles);
    room.players.forEach((p, idx) => {
      p.role = shuffled[idx];
      p.alive = true;
      p.shaibChecksLeft = 3;
      p.inspectMsg = null;
    });
    room.phase = 'night';
    room.round = 1;
    room.nightKillVotes = {};
    room.nightSaveTarget = null;
    room.dayVotes = {};
    room.winner = null;
    room.lastNotice = '';
    room.timerEnd = null;
    emitMafiaState(room);
  });

  socket.on('mafia:nightKill', ({ targetId }) => {
    if (!activeMafiaRoom) return;
    const room = mafiaRooms.get(activeMafiaRoom);
    if (!room || room.phase !== 'night') return;
    const me = room.players.find((p) => p.id === socket.id && p.alive);
    if (!me || me.role !== 'killer') return;
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target) return;
    room.nightKillVotes[me.id] = target.id;
    tryResolveNight(room);
    emitMafiaState(room);
  });

  socket.on('mafia:nightSave', ({ targetId }) => {
    if (!activeMafiaRoom) return;
    const room = mafiaRooms.get(activeMafiaRoom);
    if (!room || room.phase !== 'night') return;
    const me = room.players.find((p) => p.id === socket.id && p.alive);
    if (!me || me.role !== 'doctor') return;
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target) return;
    room.nightSaveTarget = target.id;
    tryResolveNight(room);
    emitMafiaState(room);
  });

  socket.on('mafia:shaibInspect', ({ targetId }) => {
    if (!activeMafiaRoom) return;
    const room = mafiaRooms.get(activeMafiaRoom);
    if (!room || room.phase !== 'night') return;
    const me = room.players.find((p) => p.id === socket.id && p.alive);
    if (!me || me.role !== 'shaib' || me.shaibChecksLeft <= 0) return;
    const target = room.players.find((p) => p.id === targetId && p.alive);
    if (!target) return;

    const labels = { killer: '🔪 قاتل', shaib: '👴 الشايب', doctor: '🩺 طبيب', citizen: '👤 مواطن' };
    me.shaibChecksLeft -= 1;
    // Result is stored ONLY on Shaib's own object — never broadcast to others!
    me.inspectMsg = `نتيجة كشفك السري: (${target.name}) هو ${labels[target.role]}`;
    emitMafiaState(room);
  });

  socket.on('mafia:vote', ({ targetId }) => {
    if (!activeMafiaRoom) return;
    const room = mafiaRooms.get(activeMafiaRoom);
    if (!room || room.phase !== 'day') return;
    const me = room.players.find((p) => p.id === socket.id && p.alive);
    if (!me) return;
    if (targetId !== 'skip' && !room.players.some((p) => p.id === targetId && p.alive)) return;
    room.dayVotes[me.id] = targetId;
    tryResolveDayVote(room);
    emitMafiaState(room);
  });

  socket.on('disconnect', () => {
    if (activeCnRoom) {
      const room = cnRooms.get(activeCnRoom);
      if (room && room.phase === 'lobby') {
        for (const r of ['redLeader', 'redAgent', 'blueLeader', 'blueAgent']) {
          if (room.seats[r] && room.seats[r].id === socket.id) room.seats[r] = null;
        }
        emitCnState(room);
      }
    }
    if (activeMafiaRoom) {
      const room = mafiaRooms.get(activeMafiaRoom);
      if (room && room.phase === 'setup') {
        room.players = room.players.filter((p) => p.id !== socket.id);
        if (room.hostId === socket.id) room.hostId = room.players[0]?.id || null;
        emitMafiaState(room);
      }
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`SL Games Online listening on port ${PORT}`);
});