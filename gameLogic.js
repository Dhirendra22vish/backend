const { v4: uuidv4 } = require('uuid');

const rooms = {};

const createRoom = (socketId) => {
  const roomId = uuidv4().substring(0, 6).toUpperCase();
  rooms[roomId] = {
    id: roomId,
    host: socketId,
    players: [],
    state: 'LOBBY',
    timer: 0,
    intervalId: null,
    targets: {},
    guesses: {},
    actions: {},
    chat: []
  };
  return roomId;
};

const getRoom = (roomId) => rooms[roomId];

const joinRoom = (roomId, player) => {
  const room = rooms[roomId];
  if (!room) return { error: 'Room not found' };
  if (room.state !== 'LOBBY') return { error: 'Game already started' };
  if (room.players.length >= 10) return { error: 'Room is full' };
  if (room.players.find(p => p.name === player.name)) return { error: 'Name already taken in this room' };

  room.players.push({
    id: player.id,
    name: player.name,
    score: 0,
    connected: true
  });
  return { success: true, room };
};

const leaveRoom = (roomId, playerId) => {
  const room = rooms[roomId];
  if (!room) return null;
  
  if (room.state === 'LOBBY') {
    room.players = room.players.filter(p => p.id !== playerId);
    if (room.host === playerId && room.players.length > 0) {
      room.host = room.players[0].id; // Reassign host
    }
  } else {
    // Mark as disconnected if game started
    const p = room.players.find(p => p.id === playerId);
    if(p) p.connected = false;
  }
  
  if (room.players.filter(p => p.connected).length === 0) {
    if(room.intervalId) clearInterval(room.intervalId);
    delete rooms[roomId];
    return { empty: true };
  }
  
  return { empty: false, room };
};

const assignTargets = (roomId) => {
  const room = rooms[roomId];
  const players = [...room.players];
  // Shuffle array
  for (let i = players.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [players[i], players[j]] = [players[j], players[i]];
  }

  // Circular assignment
  room.targets = {};
  for (let i = 0; i < players.length; i++) {
    const currentPlayer = players[i];
    const targetPlayer = players[(i + 1) % players.length];
    room.targets[currentPlayer.id] = targetPlayer.id;
  }
  
  // Initialize actions
  room.actions = {};
  players.forEach(p => {
    room.actions[p.id] = { secretMessage: false, fakeIdentity: false, hint: false };
  });

  room.state = 'CHAT';
  return room;
};

const recordGuess = (roomId, playerId, guessedAdmirerId) => {
  const room = rooms[roomId];
  if (!room) return;
  room.guesses[playerId] = guessedAdmirerId;
  return room;
};

const calculateScores = (roomId) => {
  const room = rooms[roomId];
  const results = [];
  
  room.players.forEach(p => {
    const myAdmirerId = Object.keys(room.targets).find(id => room.targets[id] === p.id);
    const myTargetId = room.targets[p.id];
    
    let roundScore = 0;
    
    // Condition 1: If my target guessed ME, I get +10
    if (room.guesses[myTargetId] === p.id) {
      roundScore += 10;
    }
    
    // Condition 2: If I correctly guessed my admirer, I get +7
    if (room.guesses[p.id] === myAdmirerId) {
      roundScore += 7;
    }
    
    p.score += roundScore;
    
    results.push({
      playerId: p.id,
      name: p.name,
      targetId: myTargetId,
      admirerId: myAdmirerId,
      guessedAdmirerId: room.guesses[p.id],
      roundScore,
      totalScore: p.score
    });
  });

  room.state = 'RESULT';
  return { results, players: room.players };
};

module.exports = {
  createRoom,
  getRoom,
  joinRoom,
  leaveRoom,
  assignTargets,
  recordGuess,
  calculateScores
};
