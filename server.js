const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// Game State Tracker
let rooms = {};

// Helper: Generate BODMAS question
function generateQuestion() {
    const n1 = Math.floor(Math.random() * 8) + 2;
    const n2 = Math.floor(Math.random() * 6) + 2;
    const n3 = Math.floor(Math.random() * 4) + 2;
    return {
        text: `${n1} + ${n2} × ${n3}`,
        answer: n1 + (n2 * n3)
    };
}

io.on('connection', (socket) => {
    
    // 1. Create Room
    socket.on('createRoom', () => {
        const roomId = Math.random().toString(36).substring(2, 7).toUpperCase();
        rooms[roomId] = {
            players: [{ id: socket.id, role: 'blue', pos: 1 }],
            equation: generateQuestion(),
            gameActive: false
        };
        socket.join(roomId);
        socket.emit('roomCreated', { roomId, role: 'blue' });
    });

    // 2. Join Room
    socket.on('joinRoom', (roomId) => {
        const room = rooms[roomId.toUpperCase()];
        if (room && room.players.length < 2) {
            room.players.push({ id: socket.id, role: 'green', pos: 11 });
            socket.join(roomId.toUpperCase());
            room.gameActive = true;
            
            // Notify both players game is starting
            io.to(roomId.toUpperCase()).emit('gameStart', {
                equation: room.equation.text,
                players: room.players
            });
        } else {
            socket.emit('errorMsg', 'Room not found or full!');
        }
    });

    // 3. Handle Answer Submission
    socket.on('submitAnswer', ({ roomId, answer }) => {
        const room = rooms[roomId.toUpperCase()];
        if (!room || !room.gameActive) return;

        const player = room.players.find(p => p.id === socket.id);
        if (!player) return;

        if (parseInt(answer) === room.equation.answer) {
            // Speed Winner! Move forward
            if (player.role === 'blue') player.pos = Math.min(11, player.pos + 1);
            if (player.role === 'green') player.pos = Math.max(1, player.pos - 1);
            
            // Check win conditions
            if (player.pos >= 11 || player.pos <= 1) {
                io.to(roomId.toUpperCase()).emit('gameOver', { winner: player.role, players: room.players });
                delete rooms[roomId.toUpperCase()];
                return;
            }

            // Next round equation
            room.equation = generateQuestion();
            io.to(roomId.toUpperCase()).emit('nextRound', {
                equation: room.equation.text,
                players: room.players,
                lastScorer: player.role
            });
        } else {
            // Wrong Answer: Penalty (Move backward)
            if (player.role === 'blue') player.pos = Math.max(1, player.pos - 1);
            if (player.role === 'green') player.pos = Math.min(11, player.pos + 1);
            
            io.to(roomId.toUpperCase()).emit('updatePositions', { players: room.players });
        }
    });

    socket.on('disconnect', () => {
        // Cleanup room if a player drops out
        for (const roomId in rooms) {
            const room = rooms[roomId];
            if (room.players.some(p => p.id === socket.id)) {
                io.to(roomId).emit('errorMsg', 'Opponent disconnected.');
                delete rooms[roomId];
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server blasting off on port ${PORT}`));
