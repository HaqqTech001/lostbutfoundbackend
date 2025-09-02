// const express = require('express');
// const bcrypt = require('bcryptjs');
// const jwt = require('jsonwebtoken');
// const { body, validationResult } = require('express-validator');
// const { getConnection } = require('../config/database');
// const { generateTokens, verifyRefreshToken } = require('../utils/auth');
// const { sendVerificationEmail } = require('../utils/email');

// const router = express.Router();

// // Register
// router.post('/register', [
//   body('email').isEmail().normalizeEmail(),
//   body('password').isLength({ min: 6 }),
//   body('full_name').trim().isLength({ min: 2 }),
//   body('phone').optional().isMobilePhone()
// ], async (req, res) => {
//   try {
//     const errors = validationResult(req);
//     if (!errors.isEmpty()) {
//       return res.status(400).json({ errors: errors.array() });
//     }

//     const { email, password, full_name, phone } = req.body;
//     const connection = getConnection();

//     // Check if user exists
//     const [existingUsers] = await connection.execute(
//       'SELECT id FROM users WHERE email = ?',
//       [email]
//     );

//     if (existingUsers.length > 0) {
//       return res.status(400).json({ message: 'User already exists' });
//     }

//     // Hash password
//     const hashedPassword = await bcrypt.hash(password, 12);

//     // Insert user
//     const [result] = await connection.execute(
//       'INSERT INTO users (email, password, full_name, phone, is_verified) VALUES (?, ?, ?, ?, ?)',
//       [email, hashedPassword, full_name, phone, true]
//     );

//     // For development, we'll auto-verify users
//     // In production, uncomment the email verification:
//     // const verificationToken = jwt.sign({ email }, process.env.JWT_SECRET);
//     // await sendVerificationEmail(email, verificationToken);

//     res.status(201).json({
//       message: 'User registered successfully. You can now login.',
//       userId: result.insertId
//     });
//   } catch (error) {
//     console.error('Registration error:', error);
//     res.status(500).json({ message: 'Server error' });
//   }
// });

// // Login
// router.post('/login', [
//   body('email').isEmail().normalizeEmail(),
//   body('password').exists()
// ], async (req, res) => {
//   try {
//     const errors = validationResult(req);
//     if (!errors.isEmpty()) {
//       return res.status(400).json({ errors: errors.array() });
//     }

//     const { email, password } = req.body;
//     const connection = getConnection();

//     // Get user
//     const [users] = await connection.execute(
//       'SELECT id, email, password, full_name, role, is_verified FROM users WHERE email = ?',
//       [email]
//     );

//     if (users.length === 0) {
//       return res.status(400).json({ message: 'Invalid credentials' });
//     }

//     const user = users[0];

//     // Check password
//     const isPasswordValid = await bcrypt.compare(password, user.password);
//     if (!isPasswordValid) {
//       return res.status(400).json({ message: 'Invalid credentials' });
//     }

//     // Skip email verification for development
//     // In production, uncomment this:
//     // if (!user.is_verified) {
//     //   return res.status(400).json({ message: 'Please verify your email first' });
//     // }

//     // Generate tokens
//     const { accessToken, refreshToken } = generateTokens(user.id);

//     // Store refresh token
//     await connection.execute(
//       'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES (?, ?, ?)',
//       [user.id, refreshToken, new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)]
//     );

//     res.json({
//       message: 'Login successful',
//       user: {
//         id: user.id,
//         email: user.email,
//         full_name: user.full_name,
//         role: user.role
//       },
//       accessToken,
//       refreshToken
//     });
//   } catch (error) {
//     console.error('Login error:', error);
//     res.status(500).json({ message: 'Server error' });
//   }
// });

// // Verify email
// router.get('/verify/:token', async (req, res) => {
//   try {
//     const { token } = req.params;
//     const decoded = jwt.verify(token, process.env.JWT_SECRET);
//     const connection = getConnection();

//     await connection.execute(
//       'UPDATE users SET is_verified = TRUE, verification_token = NULL WHERE email = ?',
//       [decoded.email]
//     );

//     res.json({ message: 'Email verified successfully' });
//   } catch (error) {
//     console.error('Verification error:', error);
//     res.status(400).json({ message: 'Invalid or expired token' });
//   }
// });

// // Refresh token
// router.post('/refresh', async (req, res) => {
//   try {
//     const { refreshToken } = req.body;
    
//     if (!refreshToken) {
//       return res.status(401).json({ message: 'Refresh token required' });
//     }

//     const userId = await verifyRefreshToken(refreshToken);
//     const { accessToken, refreshToken: newRefreshToken } = generateTokens(userId);

//     res.json({
//       accessToken,
//       refreshToken: newRefreshToken
//     });
//   } catch (error) {
//     console.error('Refresh token error:', error);
//     res.status(401).json({ message: 'Invalid refresh token' });
//   }
// });

// module.exports = router;


const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { getConnection } = require('../config/database');

const router = express.Router();

// ADD THESE TOKEN FUNCTIONS DIRECTLY IN THE ROUTES FILE
const generateTokens = (userId) => {
  if (!process.env.JWT_SECRET || !process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT secrets are not configured');
  }

  const accessToken = jwt.sign(
    { userId }, 
    process.env.JWT_SECRET, 
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
  
  const refreshToken = jwt.sign(
    { userId }, 
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
  );
  
  return { accessToken, refreshToken };
};

const verifyRefreshToken = async (token) => {
  try {
    if (!process.env.JWT_REFRESH_SECRET) {
      throw new Error('JWT_REFRESH_SECRET is not configured');
    }
    
    const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    return decoded.userId;
  } catch (error) {
    console.error('Refresh token verification failed:', error);
    
    if (error.name === 'TokenExpiredError') {
      throw new Error('Refresh token expired');
    }
    
    if (error.name === 'JsonWebTokenError') {
      throw new Error('Invalid refresh token');
    }
    
    throw new Error('Refresh token verification failed');
  }
};

// Register endpoint
router.post('/register', [
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 6 }),
  body('full_name').trim().isLength({ min: 2 }),
  body('phone').optional().isMobilePhone()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { email, password, full_name, phone } = req.body;
    const connection = getConnection();

    // Check if user exists
    const [existingUsers] = await connection.execute(
      'SELECT id FROM users WHERE email = ?',
      [email]
    );

    if (existingUsers.length > 0) {
      return res.status(400).json({ message: 'User already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Insert user
    const [result] = await connection.execute(
      'INSERT INTO users (email, password, full_name, phone, is_verified) VALUES (?, ?, ?, ?, ?)',
      [email, hashedPassword, full_name, phone, true]
    );

    res.status(201).json({
      message: 'User registered successfully. You can now login.',
      userId: result.insertId
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Login endpoint
router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').exists()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { email, password } = req.body;
    const connection = getConnection();

    // Get user
    const [users] = await connection.execute(
      'SELECT id, email, password, full_name, role, is_verified FROM users WHERE email = ?',
      [email]
    );

    if (users.length === 0) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    const user = users[0];

    // Check password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    // Generate tokens - USING THE LOCAL FUNCTION
    const { accessToken, refreshToken } = generateTokens(user.id);

    // Store refresh token
    await connection.execute(
      'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES (?, ?, ?)',
      [user.id, refreshToken, new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)]
    );

    res.json({
      message: 'Login successful',
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role
      },
      accessToken,
      refreshToken
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Refresh token endpoint
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    
    if (!refreshToken) {
      return res.status(401).json({ message: 'Refresh token required' });
    }

    const userId = await verifyRefreshToken(refreshToken);
    const { accessToken, refreshToken: newRefreshToken } = generateTokens(userId);

    res.json({
      accessToken,
      refreshToken: newRefreshToken
    });
  } catch (error) {
    console.error('Refresh token error:', error);
    res.status(401).json({ message: 'Invalid refresh token' });
  }
});

module.exports = router;