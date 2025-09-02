
const express = require('express');
const { body, validationResult, param, query } = require('express-validator');
const { getConnection } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Helper function to ensure proper parameter types for MySQL
const prepareParams = (params) => {
  return params.map(param => {
    if (param === null || param === undefined) {
      return null;
    }
    
    // Convert string numbers to actual numbers
    if (typeof param === 'string' && !isNaN(param) && param.trim() !== '') {
      const num = Number(param);
      return Number.isInteger(num) ? Math.floor(num) : num;
    }
    
    // Convert boolean strings
    if (param === 'true') return true;
    if (param === 'false') return false;
    
    return param;
  });
};

// Validate deviceId parameter
router.param('deviceId', (req, res, next, deviceId) => {
  if (!/^\d+$/.test(deviceId)) {
    return res.status(400).json({ message: 'Invalid device ID' });
  }
  next();
});

// Function to recreate tables with updated schema (for development purposes)
// GET /devices/:deviceId/chats - Get chat messages for a device
router.get('/:deviceId/chats', 
  authenticateToken,
  [
    param('deviceId').isInt({ min: 1 }),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 })
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { deviceId } = req.params;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 50));
      const offset = (page - 1) * limit;
      const deviceIdInt = parseInt(deviceId, 10);

      const connection = getConnection();
      try {
        const [deviceCheck] = await connection.execute(
          `SELECT d.id, d.user_id, COALESCE(da.has_access, FALSE) as has_access
           FROM devices d 
           LEFT JOIN device_access da ON d.id = da.device_id AND da.user_id = ?
           WHERE d.id = ? AND d.is_active = TRUE 
           AND (d.user_id = ? OR da.has_access = TRUE)`,
          [req.user.userId, deviceIdInt, req.user.userId]
        );

          
      } catch (tableError) {
        if (tableError.code === 'ER_NO_SUCH_TABLE') {
          const [deviceCheck] = await connection.execute(
            `SELECT d.id, d.user_id
             FROM devices d 
             WHERE d.id = ? AND d.is_active = TRUE 
             AND d.user_id = ?`,
            [deviceIdInt, req.user.userId]
          );

          if (deviceCheck.length === 0) {
            return res.status(403).json({ message: 'Access denied to this device chat' });
          }
        } else {
          throw tableError;
        }
      }

      // Get chat messages with pagination
      const query = `
        SELECT c.*, 
               sender.full_name as sender_name,
               receiver.full_name as receiver_name
        FROM chats c
        JOIN users sender ON c.sender_id = sender.id
        JOIN users receiver ON c.receiver_id = receiver.id
        WHERE c.device_id = ?
        ORDER BY c.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `;

      const [messages] = await connection.execute(query, [deviceIdInt]);

      // Mark messages as read
      await connection.execute(
        'UPDATE chats SET is_read = TRUE WHERE device_id = ? AND receiver_id = ? AND is_read = FALSE',
        [deviceIdInt, req.user.userId]
      );

      // Get total count for pagination metadata
      const [countResult] = await connection.execute(
        'SELECT COUNT(*) as total FROM chats WHERE device_id = ?',
        [deviceIdInt]
      );

      res.json({ 
        messages: messages.reverse(),
        pagination: {
          page,
          limit,
          total: countResult[0].total,
          pages: Math.ceil(countResult[0].total / limit)
        }
      });
    } catch (error) {
      console.error('Get chat messages error:', error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);
// Send chat message
// In your chat.js routes file, modify the send message endpoint:

// Send chat message - REMOVE ACCESS CHECK
// In chat.js, simplify the send message endpoint:
router.post('/:deviceId', authenticateToken, [
  param('deviceId').isInt({ min: 1 }),
  body('message').trim().isLength({ min: 1 }),
  body('receiver_id').isInt({ min: 1 }),
  body('message_type').optional().isIn(['text', 'image', 'location'])
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { deviceId } = req.params;
    const { message, receiver_id, message_type = 'text' } = req.body;
    const connection = getConnection();

    // REMOVED: Device access check - anyone can message about lost devices

    // Verify device exists (simple check only)
    const [deviceCheck] = await connection.execute(
      'SELECT id FROM devices WHERE id = ? AND is_active = TRUE',
      [parseInt(deviceId, 10)]
    );

    if (deviceCheck.length === 0) {
      return res.status(404).json({ message: 'Device not found' });
    }

    // Verify receiver exists
    const [receiverCheck] = await connection.execute(
      'SELECT id FROM users WHERE id = ?',
      [parseInt(receiver_id, 10)]
    );

    if (receiverCheck.length === 0) {
      return res.status(404).json({ message: 'Receiver not found' });
    }

    // Prevent sending message to yourself
    if (parseInt(receiver_id, 10) === req.user.userId) {
      return res.status(400).json({ message: 'Cannot send message to yourself' });
    }

    // Insert message (NO ACCESS CHECK)
    const [result] = await connection.execute(
      `INSERT INTO chats (device_id, sender_id, receiver_id, message, message_type)
       VALUES (?, ?, ?, ?, ?)`,
      [parseInt(deviceId, 10), req.user.userId, parseInt(receiver_id, 10), message, message_type]
    );

    // Get the created message with user details
    const [newMessage] = await connection.execute(
      `SELECT c.*, 
              sender.full_name as sender_name,
              receiver.full_name as receiver_name
       FROM chats c
       JOIN users sender ON c.sender_id = sender.id
       JOIN users receiver ON c.receiver_id = receiver.id
       WHERE c.id = ?`,
      [result.insertId]
    );

    res.status(201).json({
      message: 'Message sent successfully',
      chatMessage: newMessage[0]
    });
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get chat conversations for user - FIXED
router.get('/', authenticateToken, async (req, res) => {
  try {
    const connection = getConnection();
    const userIdInt = parseInt(req.user.userId, 10);

    // Get conversations where user has access to the device
    const [conversations] = await connection.execute(
      `SELECT DISTINCT
         d.id as device_id,
         d.device_name,
         d.image_url,
         CASE 
           WHEN d.user_id = ? THEN (
             SELECT u2.id FROM users u2 
             JOIN device_access da ON u2.id = da.user_id
             WHERE da.device_id = d.id AND u2.id != ? 
             LIMIT 1
           )
           ELSE d.user_id
         END as other_user_id,
         CASE 
           WHEN d.user_id = ? THEN (
             SELECT u2.full_name FROM users u2 
             JOIN device_access da ON u2.id = da.user_id
             WHERE da.device_id = d.id AND u2.id != ? 
             LIMIT 1
           )
           ELSE owner.full_name
         END as other_user_name,
         last_message.message as last_message,
         last_message.created_at as last_message_time,
         unread_count.count as unread_count
       FROM devices d
       JOIN users owner ON d.user_id = owner.id
       LEFT JOIN device_access da ON d.id = da.device_id
       LEFT JOIN (
         SELECT device_id, message, created_at,
                ROW_NUMBER() OVER (PARTITION BY device_id ORDER BY created_at DESC) as rn
         FROM chats
       ) last_message ON d.id = last_message.device_id AND last_message.rn = 1
       LEFT JOIN (
         SELECT device_id, COUNT(*) as count
         FROM chats
         WHERE receiver_id = ? AND is_read = FALSE
         GROUP BY device_id
       ) unread_count ON d.id = unread_count.device_id
       WHERE (d.user_id = ? OR da.user_id = ?) AND d.is_active = TRUE
       ORDER BY last_message.created_at DESC`,
      prepareParams([
        userIdInt, userIdInt, userIdInt, userIdInt, 
        userIdInt, userIdInt, userIdInt
      ])
    );

    res.json({ conversations });
  } catch (error) {
    console.error('Get conversations error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Share device with another user (grant access)
// router.post('/:deviceId/share', authenticateToken, [
//   param('deviceId').isInt({ min: 1 }),
//   body('user_id').isInt({ min: 1 })
// ], async (req, res) => {
//   try {
//     const errors = validationResult(req);
//     if (!errors.isEmpty()) {
//       return res.status(400).json({ errors: errors.array() });
//     }

//     const { deviceId } = req.params;
//     const { user_id } = req.body;
//     const connection = getConnection();

//     // Convert parameters to proper types
//     const deviceIdInt = parseInt(deviceId, 10);
//     const userIdInt = parseInt(req.user.userId, 10);
//     const targetUserIdInt = parseInt(user_id, 10);

//     // Check if user owns the device
//     const [deviceCheck] = await connection.execute(
//       'SELECT id FROM devices WHERE id = ? AND user_id = ? AND is_active = TRUE',
//       prepareParams([deviceIdInt, userIdInt])
//     );

//     if (deviceCheck.length === 0) {
//       return res.status(403).json({ message: 'Only device owner can share access' });
//     }

//     // Check if target user exists
//     const [userCheck] = await connection.execute(
//       'SELECT id FROM users WHERE id = ?',
//       prepareParams([targetUserIdInt])
//     );

//     if (userCheck.length === 0) {
//       return res.status(404).json({ message: 'User not found' });
//     }

//     // Prevent sharing with yourself
//     if (targetUserIdInt === userIdInt) {
//       return res.status(400).json({ message: 'Cannot share device with yourself' });
//     }

//     // Check if access already exists
//     const [existingAccess] = await connection.execute(
//       'SELECT id FROM device_access WHERE device_id = ? AND user_id = ?',
//       prepareParams([deviceIdInt, targetUserIdInt])
//     );

//     if (existingAccess.length > 0) {
//       return res.status(400).json({ message: 'User already has access to this device' });
//     }

//     // Grant access
//     await connection.execute(
//       'INSERT INTO device_access (device_id, user_id, has_access) VALUES (?, ?, TRUE)',
//       prepareParams([deviceIdInt, targetUserIdInt])
//     );

//     res.status(201).json({ message: 'Device access granted successfully' });
//   } catch (error) {
//     console.error('Share device error:', error);
//     res.status(500).json({ message: 'Server error' });
//   }
// });

// Revoke device access from a user
// router.delete('/:deviceId/share/:userId', authenticateToken, [
//   param('deviceId').isInt({ min: 1 }),
//   param('userId').isInt({ min: 1 })
// ], async (req, res) => {
//   try {
//     const errors = validationResult(req);
//     if (!errors.isEmpty()) {
//       return res.status(400).json({ errors: errors.array() });
//     }

//     const { deviceId, userId } = req.params;
//     const connection = getConnection();

//     // Convert parameters to proper types
//     const deviceIdInt = parseInt(deviceId, 10);
//     const userIdInt = parseInt(req.user.userId, 10);
//     const targetUserIdInt = parseInt(userId, 10);

//     // Check if user owns the device
//     const [deviceCheck] = await connection.execute(
//       'SELECT id FROM devices WHERE id = ? AND user_id = ? AND is_active = TRUE',
//       prepareParams([deviceIdInt, userIdInt])
//     );

//     if (deviceCheck.length === 0) {
//       return res.status(403).json({ message: 'Only device owner can revoke access' });
//     }

//     // Revoke access
//     const [result] = await connection.execute(
//       'DELETE FROM device_access WHERE device_id = ? AND user_id = ?',
//       prepareParams([deviceIdInt, targetUserIdInt])
//     );

//     if (result.affectedRows === 0) {
//       return res.status(404).json({ message: 'Access record not found' });
//     }

//     res.json({ message: 'Device access revoked successfully' });
//   } catch (error) {
//     console.error('Revoke access error:', error);
//     res.status(500).json({ message: 'Server error' });
//   }
// });



module.exports = router;