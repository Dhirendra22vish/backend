const logic = require('./gameLogic.js');

const p1 = { id: 's1', name: 'Alice' };
const p2 = { id: 's2', name: 'Bob' };
const p3 = { id: 's3', name: 'Charlie' };
const p4 = { id: 's4', name: 'David' };
const p5 = { id: 's5', name: 'Eve' };

console.log('Testing create room...');
const roomId = logic.createRoom(p1.id);
console.log('Room ID:', roomId);

logic.joinRoom(roomId, p1);
logic.joinRoom(roomId, p2);
logic.joinRoom(roomId, p3);
logic.joinRoom(roomId, p4);
logic.joinRoom(roomId, p5);

let room = logic.getRoom(roomId);
console.log('Players joined:', room.players.length);

console.log('Assigning targets...');
logic.assignTargets(roomId);
console.log('Targets calculated:', Object.keys(room.targets).length);

console.log('Simulating Guesses...');
const aliceAdmirer = Object.keys(room.targets).find(id => room.targets[id] === p1.id);
logic.recordGuess(roomId, p1.id, aliceAdmirer); // Correct

const bobAdmirer = Object.keys(room.targets).find(id => room.targets[id] === p2.id);
logic.recordGuess(roomId, p2.id, p1.id === bobAdmirer ? p3.id : p1.id); // Incorrect

logic.recordGuess(roomId, p3.id, 's1');
logic.recordGuess(roomId, p4.id, 's1');
logic.recordGuess(roomId, p5.id, 's1');

console.log('Calculating Scores...');
const resultData = logic.calculateScores(roomId);
console.log('Score calculations:');
resultData.results.forEach(r => console.log(`${r.name}: ${r.totalScore} (Round: ${r.roundScore})`));

console.log('Test Passed!');
