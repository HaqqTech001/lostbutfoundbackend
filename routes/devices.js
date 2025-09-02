const express = require('express');
const { body, validationResult, query, param } = require('express-validator');
const { getConnection } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

const router = express.Router();

// Helper to parse integers safely
const parseNumber = (value, defaultValue) => {
  const parsed = parseInt(value);
  return isNaN(parsed) ? defaultValue : parsed;
};

// GET /devices - Get all devices with optional filters (KEEP ONLY ONE VERSION)
router.get(
  '/',
  [
    query('status').optional().isIn(['registered', 'lost', 'found']),
    query('search').optional().isString(),
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 50 }),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { status, search } = req.query;
      const page = parseNumber(req.query.page, 1);
      const limit = parseNumber(req.query.limit, 12);
      const offset = (page - 1) * limit;

      const connection = getConnection();

      // Build dynamic SQL
      let sql = `
        SELECT d.*, u.full_name as owner_name, u.phone as owner_phone
        FROM devices d
        JOIN users u ON d.user_id = u.id
        WHERE d.is_active = TRUE
      `;
      const params = [];

      if (status) {
        sql += ' AND d.status = ?';
        params.push(status);
      }

      if (search) {
        sql += ' AND (d.device_name LIKE ? OR d.brand LIKE ? OR d.model LIKE ? OR d.description LIKE ?)';
        const searchParam = `%${search}%`;
        params.push(searchParam, searchParam, searchParam, searchParam);
      }

      // Use template literals for LIMIT and OFFSET to avoid parameter issues
      sql += ` ORDER BY d.created_at DESC LIMIT ${limit} OFFSET ${offset}`;

      const [devices] = await connection.execute(sql, params);

      // Total count for pagination
      let countSql = 'SELECT COUNT(*) as total FROM devices d WHERE d.is_active = TRUE';
      const countParams = [];
      
      if (status) {
        countSql += ' AND d.status = ?';
        countParams.push(status);
      }
      
      if (search) {
        countSql += ' AND (d.device_name LIKE ? OR d.brand LIKE ? OR d.model LIKE ? OR d.description LIKE ?)';
        const searchParam = `%${search}%`;
        countParams.push(searchParam, searchParam, searchParam, searchParam);
      }

      const [countResult] = await connection.execute(countSql, countParams);
      const total = countResult[0].total;

      res.json({
        devices,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      });
    } catch (error) {
      console.error('Get devices error:', error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// POST /devices - Register a new device
router.post(
  '/',
  authenticateToken,
  upload.single('image'),
  [
    body('device_name').trim().isLength({ min: 1 }),
    body('brand').optional().trim(),
    body('model').optional().trim(),
    body('imei').optional().isLength({ min: 15, max: 17 }),
    body('serial_number').optional().trim(),
    body('description').optional().trim(),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { device_name, brand, model, imei, serial_number, description } = req.body;
      const image_url = req.file ? `/uploads/${req.file.filename}` : null;
      const connection = getConnection();

      const [result] = await connection.execute(
        `INSERT INTO devices (user_id, device_name, brand, model, imei, serial_number, description, image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [req.user.userId, device_name, brand, model, imei, serial_number, description, image_url]
      );

      const [newDevice] = await connection.execute(
        'SELECT * FROM devices WHERE id = ?',
        [result.insertId]
      );

      res.status(201).json({ 
        message: 'Device registered successfully', 
        device: newDevice[0] 
      });
    } catch (error) {
      console.error('Register device error:', error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// PUT /devices/:id/flag - Flag device as lost
router.put(
  '/:id/flag',
  authenticateToken,
  [
    param('id').isInt({ min: 1 }),
    body('location_lost').trim().isLength({ min: 1 }),
    body('date_lost').isISO8601(),
    body('reward_amount').optional().isFloat({ min: 0 }),
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ 
          message: 'Validation failed',
          errors: errors.array() 
        });
      }

      const { id } = req.params;
      const { location_lost, date_lost, reward_amount = 0 } = req.body;
      const connection = getConnection();

      // Check if device belongs to user
      const [devices] = await connection.execute(
        'SELECT id, user_id FROM devices WHERE id = ? AND is_active = TRUE',
        [id]
      );

      if (devices.length === 0) {
        return res.status(404).json({ message: 'Device not found' });
      }

      if (devices[0].user_id !== req.user.userId) {
        return res.status(403).json({ message: 'Not authorized' });
      }

      // Update device status
      const [updateResult] = await connection.execute(
        `UPDATE devices SET 
          status = 'lost', 
          location_lost = ?, 
          date_lost = ?, 
          reward_amount = ?,
          updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [location_lost, date_lost, reward_amount, id]
      );

      if (updateResult.affectedRows === 0) {
        return res.status(500).json({ message: 'Failed to update device' });
      }

      res.json({ message: 'Device flagged as lost successfully' });
    } catch (error) {
      console.error('Flag device error:', error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

// GET /devices/:id - Get device by ID
router.get('/:id', 
  [
    param('id').isInt({ min: 1 })
  ],
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { id } = req.params;
      const connection = getConnection();
      
      const [devices] = await connection.execute(
        `SELECT d.*, u.full_name as owner_name, u.phone as owner_phone, u.email as owner_email
         FROM devices d
         JOIN users u ON d.user_id = u.id
         WHERE d.id = ? AND d.is_active = TRUE`,
        [id]
      );

      if (devices.length === 0) {
        return res.status(404).json({ message: 'Device not found' });
      }

      res.json({ device: devices[0] });
    } catch (error) {
      console.error('Get device error:', error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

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

      // Check if user has access to this device
      const [deviceCheck] = await connection.execute(
        `SELECT d.id, d.user_id, COALESCE(da.has_access, FALSE) as has_access
         FROM devices d 
         LEFT JOIN device_access da ON d.id = da.device_id AND da.user_id = ?
         WHERE d.id = ? AND d.is_active = TRUE 
         AND (d.user_id = ? OR da.has_access = TRUE)`,
        [req.user.userId, deviceIdInt, req.user.userId]
      );

      if (deviceCheck.length === 0) {
        return res.status(403).json({ message: 'Access denied to this device' });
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
      // console.error('Get chat messages error:', error);
      res.status(500).json({ message: 'Server error' });
    }
  }
);

module.exports = router;