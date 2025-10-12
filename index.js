const express = require("express");
const cors = require("cors");
const path = require("path");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: [
      "http://localhost:5173",
      "https://5020-2409-40c4-f-2dec-7d81-afe6-eb8e-b4d2.ngrok-free.app",
      "http://127.0.0.1:4040"
    ],
    methods: ["GET", "POST"],
  },
});


app.set("view engine", "ejs");
app.use(cors());
app.use(express.static(path.join(__dirname, "public")));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

let waitingUsers = [];
let rooms = {};

io.on("connection", (socket) => {
  // JOIN ROOM
  socket.on("joinroom", () => {
    if (waitingUsers.length > 0) {
      const partnerId = waitingUsers.shift();
      const partnerSocket = io.sockets.sockets.get(partnerId);

      if (partnerSocket && partnerSocket.connected) {
        const roomName = generateRoomName();

        rooms[roomName] = {
          users: [socket.id, partnerId],
        };

        socket.join(roomName);
        partnerSocket.join(roomName);

        io.to(roomName).emit("joined", roomName);
        console.log(`Room created: ${roomName}`);
      } else {
        waitingUsers.push(socket.id); // Fallback if partner is disconnected
      }
    } else {
      waitingUsers.push(socket.id);
    }
  });

  // SKIP ROOM
  socket.on("skipped", (room) => {
    console.log(`Skip triggered for room: ${room}`);
    io.to(room).emit("leave");

    if (rooms[room]) {
      delete rooms[room];
      console.log(`Room deleted: ${room}`);
    }
  });

  // SIGNALING
  socket.on("signalingMessage", ({ room, message }) => {
    socket.broadcast.to(room).emit("signalingMessage", message);
  });

  // DISCONNECT
  socket.on("disconnect", () => {
    console.log(`User disconnected: ${socket.id}`);

    // Remove from waiting list
    const idx = waitingUsers.indexOf(socket.id);
    if (idx !== -1) {
      waitingUsers.splice(idx, 1);
      console.log(`Removed from waiting list: ${socket.id}`);
    }

    // Find and clean up the room the user was in
    const roomName = Object.keys(rooms).find((room) =>
      rooms[room].users.includes(socket.id)
    );

    if (roomName) {
      const partnerId = rooms[roomName].users.find((id) => id !== socket.id);
      delete rooms[roomName];
      console.log(`Room deleted due to disconnect: ${roomName}`);

      const partnerSocket = io.sockets.sockets.get(partnerId);

      if (partnerSocket && partnerSocket.connected) {
        if (waitingUsers.length > 0) {
          const newPartnerId = waitingUsers.shift();
          const newPartner = io.sockets.sockets.get(newPartnerId);

          if (newPartner && newPartner.connected) {
            const newRoom = generateRoomName();

            rooms[newRoom] = {
              users: [partnerId, newPartnerId],
            };

            partnerSocket.join(newRoom);
            newPartner.join(newRoom);
            io.to(newRoom).emit("joined", newRoom);
            console.log(`New room created: ${newRoom}`);
          }
        } else {
          waitingUsers.push(partnerId);
          console.log(`${partnerId} added back to waiting list`);
        }
      }
    }

    io.emit("totalUsers", io.engine.clientsCount);
  });
});

// View route
app.get("/", (req, res) => {
  res.render("index");
});


// Helper function to generate unique room names
function generateRoomName() {
  return `room-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
}

// Start server
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server is running: http://localhost:${PORT}`);
});
