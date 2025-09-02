// const jwt = require('jsonwebtoken');
// const { getConnection } = require('../config/database');

// function generateTokens(userId) {
//   const accessToken = jwt.sign(
//     { userId },
//     process.env.JWT_SECRET,
//     { expiresIn: process.env.JWT_EXPIRES_IN }
//   );

//   const refreshToken = jwt.sign(
//     { userId },
//     process.env.JWT_REFRESH_SECRET,
//     { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN }
//   );

//   return { accessToken, refreshToken };
// }

// async function verifyRefreshToken(token) {
//   try {
//     const decoded = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
//     const connection = getConnection();

//     // Check if refresh token exists in database
//     const [tokens] = await connection.execute(
//       'SELECT user_id FROM refresh_tokens WHERE token = ? AND expires_at > NOW()',
//       [token]
//     );

//     if (tokens.length === 0) {
//       throw new Error('Invalid refresh token');
//     }

//     // Remove old refresh token
//     await connection.execute(
//       'DELETE FROM refresh_tokens WHERE token = ?',
//       [token]
//     );

//     return decoded.userId;
//   } catch (error) {
//     throw new Error('Invalid refresh token');
//   }
// }

// module.exports = {
//   generateTokens,
//   verifyRefreshToken
// };