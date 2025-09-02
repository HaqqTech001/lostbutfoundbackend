const express = require('express');
const { body, validationResult } = require('express-validator');
const { getConnection } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Get appointments for user
router.get('/', authenticateToken, async (req, res) => {
  try {
    const connection = getConnection();

    const [appointments] = await connection.execute(
      `SELECT a.*, 
              d.device_name,
              d.image_url as device_image,
              requester.full_name as requester_name,
              requester.phone as requester_phone,
              owner.full_name as owner_name,
              owner.phone as owner_phone
       FROM appointments a
       JOIN devices d ON a.device_id = d.id
       JOIN users requester ON a.requester_id = requester.id
       JOIN users owner ON a.device_owner_id = owner.id
       WHERE a.requester_id = ? OR a.device_owner_id = ?
       ORDER BY a.appointment_date ASC`,
      [req.user.userId, req.user.userId]
    );

    res.json({ appointments });
  } catch (error) {
    console.error('Get appointments error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Book appointment
router.post('/', authenticateToken, [
  body('device_id').isInt(),
  body('appointment_date').isISO8601(),
  body('location').trim().isLength({ min: 1 }),
  body('notes').optional().trim()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { device_id, appointment_date, location, notes } = req.body;
    const connection = getConnection();

    // Get device owner
    const [devices] = await connection.execute(
      'SELECT user_id FROM devices WHERE id = ? AND is_active = TRUE',
      [device_id]
    );

    if (devices.length === 0) {
      return res.status(404).json({ message: 'Device not found' });
    }

    const deviceOwnerId = devices[0].user_id;

    if (deviceOwnerId === req.user.userId) {
      return res.status(400).json({ message: 'Cannot book appointment with yourself' });
    }

    // Check if appointment already exists
    const [existingAppointment] = await connection.execute(
      'SELECT id FROM appointments WHERE device_id = ? AND requester_id = ? AND status != "cancelled"',
      [device_id, req.user.userId]
    );

    if (existingAppointment.length > 0) {
      return res.status(400).json({ message: 'Appointment already exists for this device' });
    }

    // Create appointment
    const [result] = await connection.execute(
      `INSERT INTO appointments (device_id, requester_id, device_owner_id, appointment_date, location, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [device_id, req.user.userId, deviceOwnerId, appointment_date, location, notes]
    );

    // Get created appointment with details
    const [newAppointment] = await connection.execute(
      `SELECT a.*, 
              d.device_name,
              requester.full_name as requester_name,
              owner.full_name as owner_name
       FROM appointments a
       JOIN devices d ON a.device_id = d.id
       JOIN users requester ON a.requester_id = requester.id
       JOIN users owner ON a.device_owner_id = owner.id
       WHERE a.id = ?`,
      [result.insertId]
    );

    res.status(201).json({
      message: 'Appointment booked successfully',
      appointment: newAppointment[0]
    });
  } catch (error) {
    console.error('Book appointment error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Update appointment status
router.put('/:id', authenticateToken, [
  body('status').isIn(['pending', 'confirmed', 'completed', 'cancelled'])
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { status } = req.body;
    const connection = getConnection();

    // Check if user has permission to update
    const [appointments] = await connection.execute(
      'SELECT requester_id, device_owner_id FROM appointments WHERE id = ?',
      [id]
    );

    if (appointments.length === 0) {
      return res.status(404).json({ message: 'Appointment not found' });
    }

    const appointment = appointments[0];
    if (appointment.requester_id !== req.user.userId && appointment.device_owner_id !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    // Update appointment
    await connection.execute(
      'UPDATE appointments SET status = ? WHERE id = ?',
      [status, id]
    );

    res.json({ message: 'Appointment updated successfully' });
  } catch (error) {
    console.error('Update appointment error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get appointment details
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const connection = getConnection();

    const [appointments] = await connection.execute(
      `SELECT a.*, 
              d.device_name,
              d.image_url as device_image,
              requester.full_name as requester_name,
              requester.phone as requester_phone,
              owner.full_name as owner_name,
              owner.phone as owner_phone
       FROM appointments a
       JOIN devices d ON a.device_id = d.id
       JOIN users requester ON a.requester_id = requester.id
       JOIN users owner ON a.device_owner_id = owner.id
       WHERE a.id = ?`,
      [id]
    );

    if (appointments.length === 0) {
      return res.status(404).json({ message: 'Appointment not found' });
    }

    const appointment = appointments[0];
    
    // Check if user has permission to view
    if (appointment.requester_id !== req.user.userId && appointment.device_owner_id !== req.user.userId) {
      return res.status(403).json({ message: 'Not authorized' });
    }

    res.json({ appointment });
  } catch (error) {
    console.error('Get appointment error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;