const jwt = require('jsonwebtoken');
const { getConnection } = require('../config/database');

function setupSocketIO(io) {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      if (!token) {
        return next(new Error('Authentication token required'));
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const connection = getConnection();
      
      const [users] = await connection.execute(
        'SELECT id, email, full_name FROM users WHERE id = ?',
        [decoded.userId]
      );

      if (users.length === 0) {
        return next(new Error('User not found'));
      }

      socket.user = users[0];
      next();
    } catch (error) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`User ${socket.user.full_name} connected`);

    // Join device-specific room
    socket.on('join_device_chat', (deviceId) => {
      socket.join(`device_${deviceId}`);
      console.log(`User ${socket.user.full_name} joined device ${deviceId} chat`);
    });

    // Handle new message
    socket.on('send_message', async (data) => {
      try {
        const { deviceId, receiverId, message, messageType = 'text' } = data;
        const connection = getConnection();

        // Validate input
        if (!deviceId || !receiverId || !message || !message.trim()) {
          socket.emit('error', { message: 'Invalid message data' });
          return;
        }

        // Prevent sending message to yourself
        if (receiverId === socket.user.id) {
          socket.emit('error', { message: 'Cannot send message to yourself' });
          return;
        }

        // Save message to database
        const [result] = await connection.execute(
          `INSERT INTO chats (device_id, sender_id, receiver_id, message, message_type)
           VALUES (?, ?, ?, ?, ?)`,
          [deviceId, socket.user.id, receiverId, message, messageType]
        );

        // Get saved message with user details
        const [savedMessage] = await connection.execute(
          `SELECT c.*, 
                  sender.full_name as sender_name,
                  receiver.full_name as receiver_name
           FROM chats c
           JOIN users sender ON c.sender_id = sender.id
           JOIN users receiver ON c.receiver_id = receiver.id
           WHERE c.id = ?`,
          [result.insertId]
        );

        // Emit to device room
        io.to(`device_${deviceId}`).emit('new_message', savedMessage[0]);

        // Create notification for receiver (only if notifications table exists)
        try {
          await connection.execute(
            `INSERT INTO notifications (user_id, title, message, type, data)
             VALUES (?, ?, ?, ?, ?)`,
            [
              receiverId,
              'New Message',
              `${socket.user.full_name} sent you a message`,
              'chat_message',
              JSON.stringify({ deviceId, messageId: result.insertId })
            ]
          );
        } catch (notifError) {
          console.log('Notification creation failed (table may not exist):', notifError.message);
        }

      } catch (error) {
        console.error('Send message error:', error);
        socket.emit('error', { message: 'Failed to send message' });
      }
    });

    // Handle typing indicator
    socket.on('typing', (data) => {
      const { deviceId, isTyping } = data;
      socket.to(`device_${deviceId}`).emit('user_typing', {
        userId: socket.user.id,
        userName: socket.user.full_name,
        isTyping
      });
    });

    socket.on('disconnect', () => {
      console.log(`User ${socket.user.full_name} disconnected`);
    });
  });
}

module.exports = { setupSocketIO };