// const jwt = require('jsonwebtoken');
// const { getConnection } = require('../config/database');

// function authenticateToken(req, res, next) {
//   const authHeader = req.headers['authorization'];
//   const token = authHeader && authHeader.split(' ')[1];

//   if (!token) {
//     return res.status(401).json({ message: 'Access token required' });
//   }

//   jwt.verify(token, process.env.JWT_SECRET, async (err, decoded) => {
//     if (err) {
//       return res.status(403).json({ message: 'Invalid or expired token' });
//     }

//     try {
//       const connection = getConnection();
//       const [users] = await connection.execute(
//         'SELECT id, email, role FROM users WHERE id = ?',
//         [decoded.userId]
//       );

//       if (users.length === 0) {
//         return res.status(403).json({ message: 'User not found' });
//       }

//       req.user = {
//         userId: decoded.userId,
//         email: users[0].email,
//         role: users[0].role
//       };
//       next();
//     } catch (error) {
//       console.error('Auth middleware error:', error);
//       return res.status(500).json({ message: 'Server error' });
//     }
//   });
// }

// function requireAdmin(req, res, next) {
//   if (req.user.role !== 'admin') {
//     return res.status(403).json({ message: 'Admin access required' });
//   }
//   next();
// }

// module.exports = {
//   authenticateToken,
//   requireAdmin
// };




const jwt = require('jsonwebtoken');
const { getConnection } = require('../config/database');

function authenticateToken(req, res, next) {
  // Check if JWT_SECRET is available
  if (!process.env.JWT_SECRET) {
    console.error('JWT_SECRET is not defined in environment variables');
    return res.status(500).json({ message: 'Server configuration error' });
  }

  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ message: 'Access token required' });
  }

  jwt.verify(token, process.env.JWT_SECRET, async (err, decoded) => {
    if (err) {
      console.error('Token verification error:', err);
      
      if (err.name === 'TokenExpiredError') {
        return res.status(403).json({ message: 'Token expired' });
      }
      
      if (err.name === 'JsonWebTokenError') {
        return res.status(403).json({ message: 'Invalid token' });
      }
      
      return res.status(403).json({ message: 'Token verification failed' });
    }

    try {
      const connection = getConnection();
      const [users] = await connection.execute(
        'SELECT id, email, full_name, role, is_verified FROM users WHERE id = ? AND is_active = TRUE',
        [decoded.userId]
      );

      if (users.length === 0) {
        return res.status(403).json({ message: 'User not found or inactive' });
      }

      req.user = {
        userId: decoded.userId,
        email: users[0].email,
        full_name: users[0].full_name,
        role: users[0].role,
        is_verified: users[0].is_verified
      };
      
      next();
    } catch (error) {
      console.error('Auth middleware error:', error);
      return res.status(500).json({ message: 'Server error during authentication' });
    }
  });
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin access required' });
  }
  next();
}

function requireVerifiedEmail(req, res, next) {
  if (!req.user.is_verified) {
    return res.status(403).json({ message: 'Email verification required' });
  }
  next();
}

module.exports = {
  authenticateToken,
  requireAdmin,
  requireVerifiedEmail
};