const logic = require('./gameLogic');

// Keeps track of socket.id -> roomId mapping
const playerRooms = {};

const getPublicRoomState = (room) => {
  // Strip sensitive info like targets and guesses before sending to all clients
  return {
    id: room.id,
    host: room.host,
    players: room.players,
    state: room.state,
    timer: room.timer,
    chat: room.chat
  };
};

module.exports = (io) => {
  io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('createRoom', ({ name }, callback) => {
      const roomId = logic.createRoom(socket.id);
      const res = logic.joinRoom(roomId, { id: socket.id, name });
      
      if (res.error) return callback(res);
      
      playerRooms[socket.id] = roomId;
      socket.join(roomId);
      callback({ success: true, room: getPublicRoomState(res.room) });
    });

    socket.on('joinRoom', ({ roomId, name }, callback) => {
      const res = logic.joinRoom(roomId, { id: socket.id, name });
      if (res.error) return callback(res);
      
      playerRooms[socket.id] = roomId;
      socket.join(roomId);
      io.to(roomId).emit('roomUpdated', getPublicRoomState(res.room));
      callback({ success: true, room: getPublicRoomState(res.room) });
    });

    socket.on('startGame', () => {
      const roomId = playerRooms[socket.id];
      const room = logic.getRoom(roomId);
      if (!room || room.host !== socket.id || room.players.length < 5) return;

      logic.assignTargets(roomId);
      
      // Send individual target data privately to each user
      room.players.forEach(p => {
        io.to(p.id).emit('targetAssigned', { 
            targetId: room.targets[p.id],
            actions: room.actions[p.id]
        });
      });

      // Start timer for chat phase (e.g. 3 minutes = 180s)
      room.timer = 180;
      room.intervalId = setInterval(() => {
        room.timer--;
        io.to(roomId).emit('timerUpdate', room.timer);
        if (room.timer <= 0) {
          clearInterval(room.intervalId);
          room.state = 'GUESS';
          io.to(roomId).emit('roomUpdated', getPublicRoomState(room));
        }
      }, 1000);

      io.to(roomId).emit('roomUpdated', getPublicRoomState(room));
    });

    socket.on('sendMessage', ({ text }) => {
      const roomId = playerRooms[socket.id];
      const room = logic.getRoom(roomId);
      if (!room || room.state !== 'CHAT') return;
      
      const p = room.players.find(p => p.id === socket.id);
      const msg = {
        id: Date.now().toString(),
        senderId: socket.id,
        senderName: p.name,
        text,
        type: 'normal',
        timestamp: new Date().toISOString()
      };
      
      room.chat.push(msg);
      io.to(roomId).emit('newMessage', msg);
    });

    socket.on('sendSecretMessage', ({ targetPlayerId, text }) => {
      const roomId = playerRooms[socket.id];
      const room = logic.getRoom(roomId);
      if (!room || room.state !== 'CHAT') return;
      if (room.actions[socket.id].secretMessage) return; // already used

      room.actions[socket.id].secretMessage = true;
      const msg = {
        id: Date.now().toString(),
        senderId: 'anonymous',
        senderName: 'Anonymous',
        text,
        type: 'secret',
        isTarget: true,
        timestamp: new Date().toISOString()
      };
      
      // Update individual actions status
      socket.emit('actionsUpdated', room.actions[socket.id]);
      // Only the recipient gets the message
      io.to(targetPlayerId).emit('newMessage', msg);
      socket.emit('newMessage', { ...msg, text: `(To ${room.players.find(p=>p.id===targetPlayerId).name}) ${text}` });
    });

    socket.on('fakeIdentity', ({ text }) => {
      const roomId = playerRooms[socket.id];
      const room = logic.getRoom(roomId);
      if (!room || room.state !== 'CHAT') return;
      if (room.actions[socket.id].fakeIdentity) return;

      room.actions[socket.id].fakeIdentity = true;
      socket.emit('actionsUpdated', room.actions[socket.id]);

      const msg = {
        id: Date.now().toString(),
        senderId: 'anonymous',
        senderName: 'Anonymous',
        text,
        type: 'fake',
        timestamp: new Date().toISOString()
      };
      room.chat.push(msg);
      io.to(roomId).emit('newMessage', msg);
    });

    socket.on('revealHint', () => {
      const roomId = playerRooms[socket.id];
      const room = logic.getRoom(roomId);
      if (!room || room.state !== 'CHAT') return;
      if (room.actions[socket.id].hint) return;

      room.actions[socket.id].hint = true;
      socket.emit('actionsUpdated', room.actions[socket.id]);

      const myAdmirerId = Object.keys(room.targets).find(id => room.targets[id] === socket.id);
      const admirer = room.players.find(p => p.id === myAdmirerId);
      
      if (admirer) {
          const hint = `Your admirer's name starts with '${admirer.name.charAt(0).toUpperCase()}'`;
          socket.emit('newMessage', {
              id: Date.now().toString(),
              senderName: 'System',
              text: hint,
              type: 'system',
              timestamp: new Date().toISOString()
          });
      }
    });

    socket.on('submitGuess', ({ guessedAdmirerId }) => {
      const roomId = playerRooms[socket.id];
      logic.recordGuess(roomId, socket.id, guessedAdmirerId);
      
      const room = logic.getRoom(roomId);
      if (Object.keys(room.guesses).length === room.players.length) {
        // Everyone guessed, move to results
        const resultData = logic.calculateScores(roomId);
        io.to(roomId).emit('resultsCalculated', resultData);
        io.to(roomId).emit('roomUpdated', getPublicRoomState(room));
      }
    });
    
    socket.on('nextRound', () => {
      const roomId = playerRooms[socket.id];
      const room = logic.getRoom(roomId);
      if (!room || room.host !== socket.id) return;
      room.state = 'LOBBY';
      room.chat = [];
      room.guesses = {};
      io.to(roomId).emit('roomUpdated', getPublicRoomState(room));
    });

    socket.on('leaveRoom', (callback) => {
      const roomId = playerRooms[socket.id];
      if (roomId) {
        const res = logic.leaveRoom(roomId, socket.id);
        delete playerRooms[socket.id];
        socket.leave(roomId);
        if (res && !res.empty) {
          io.to(roomId).emit('roomUpdated', getPublicRoomState(res.room));
        }
      }
      if (callback) callback({ success: true });
    });

    socket.on('disconnect', () => {
      const roomId = playerRooms[socket.id];
      if (roomId) {
        const res = logic.leaveRoom(roomId, socket.id);
        delete playerRooms[socket.id];
        if (res && !res.empty) {
          io.to(roomId).emit('roomUpdated', getPublicRoomState(res.room));
        }
      }
    });
  });
};
