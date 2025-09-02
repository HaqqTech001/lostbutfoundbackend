const express = require('express');
const { getConnection } = require('../config/database');
const { authenticateToken, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// Get user profile
router.get('/profile', authenticateToken, async (req, res) => {
  try {
    const connection = getConnection();

    const [users] = await connection.execute(
      'SELECT id, email, full_name, phone, role, is_verified, created_at FROM users WHERE id = ?',
      [req.user.userId]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ user: users[0] });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get user statistics
router.get('/stats', authenticateToken, async (req, res) => {
  try {
    const connection = getConnection();

    const [deviceStats] = await connection.execute(
      'SELECT COUNT(*) as total, status FROM devices WHERE user_id = ? AND is_active = TRUE GROUP BY status',
      [req.user.userId]
    );

    const [appointmentStats] = await connection.execute(
      'SELECT COUNT(*) as total FROM appointments WHERE requester_id = ? OR device_owner_id = ?',
      [req.user.userId, req.user.userId]
    );

    const [chatStats] = await connection.execute(
      'SELECT COUNT(*) as total FROM chats WHERE sender_id = ? OR receiver_id = ?',
      [req.user.userId, req.user.userId]
    );

    const stats = {
      devices: deviceStats.reduce((acc, curr) => {
        acc[curr.status] = curr.total;
        return acc;
      }, { registered: 0, lost: 0, found: 0 }),
      appointments: appointmentStats[0]?.total || 0,
      messages: chatStats[0]?.total || 0
    };

    res.json({ stats });
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// In your users.js routes file, add:
router.get('/find', authenticateToken, async (req, res) => {
  try {
    const { email } = req.query;
    if (!email) {
      return res.status(400).json({ message: 'Email parameter is required' });
    }

    const connection = getConnection();
    const [users] = await connection.execute(
      'SELECT id, full_name, email FROM users WHERE email = ?',
      [email]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json({ user: users[0] });
  } catch (error) {
    console.error('Find user error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Admin: Get all users
router.get('/admin/users', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const connection = getConnection();

    const [users] = await connection.execute(
      'SELECT id, email, full_name, phone, role, is_verified, created_at FROM users ORDER BY created_at DESC'
    );

    res.json({ users });
  } catch (error) {
    console.error('Get all users error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Admin: Get platform statistics
router.get('/admin/stats', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const connection = getConnection();

    const [userCount] = await connection.execute('SELECT COUNT(*) as total FROM users');
    const [deviceCount] = await connection.execute('SELECT COUNT(*) as total FROM devices WHERE is_active = TRUE');
    const [lostDeviceCount] = await connection.execute('SELECT COUNT(*) as total FROM devices WHERE status = "lost" AND is_active = TRUE');
    const [appointmentCount] = await connection.execute('SELECT COUNT(*) as total FROM appointments');

    const stats = {
      totalUsers: userCount[0].total,
      totalDevices: deviceCount[0].total,
      lostDevices: lostDeviceCount[0].total,
      totalAppointments: appointmentCount[0].total
    };

    res.json({ stats });
  } catch (error) {
    console.error('Get admin stats error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;