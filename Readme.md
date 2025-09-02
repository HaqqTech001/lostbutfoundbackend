# Lost But Found Naija - Backend

The backend service for **Lost But Found Naija**, a platform that helps people report and recover lost items in Nigeria.  
Built with **Node.js, Express, MySQL, and Postmark (for emails).**

---

## 🚀 Features
- User authentication (signup, login, email verification).
- Report lost and found items.
- Search for items in the database.
- Email notifications via Postmark.
- RESTful API ready for frontend integration.

---

## 🛠 Tech Stack
- **Node.js** + **Express** (server & API)
- **MySQL** (database, hosted on Railway)
- **Postmark** (transactional emails)
- **Railway** (backend deployment)

---

## ⚙️ Setup Instructions

### 1. Clone the repo
```bash
git clone https://github.com/your-username/lostbutfound-backend.git
cd lostbutfound-backend
2. Install dependencies
bash
Copy code
npm install
3. Configure environment variables
Create a .env file in the root directory:

env
Copy code
PORT=5000
DB_HOST=your-mysql-host
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your-db-password
DB_NAME=railway

POSTMARK_API_TOKEN=your-postmark-server-token
WEB_URL=https://your-frontend-domain.com
4. Run locally
bash
Copy code
npm run dev
Server will start on http://localhost:5000.

📦 Deployment (Railway)
Push this repo to GitHub.

Create a new project on Railway.

Connect the repo and set the .env variables in Railway’s dashboard.

Deploy 🚀

📡 API Endpoints (Sample)
Method	Endpoint	Description
POST	/api/auth/register	Register a new user
POST	/api/auth/login	Login user
GET	/api/items	Get all items
POST	/api/items	Report a new item

📧 Email Setup
We use Postmark for sending verification and notification emails.

Make sure your domain DNS records (SPF, DKIM, Return-Path) are verified.

👨‍💻 Author
Developed by HaqqTech 💻🇳🇬