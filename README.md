# Express.js Starter

A minimal Express.js starter application with essential middleware and best practices.

## Features

- ✅ Express.js server
- ✅ Environment variables with dotenv
- ✅ CORS enabled
- ✅ Security headers with Helmet
- ✅ Request logging with Morgan
- ✅ Error handling middleware
- ✅ Hot reload with Nodemon (dev)

## Getting Started

### Prerequisites

- Node.js (v14 or higher)
- npm or yarn

### Installation

1. Install dependencies:
```bash
npm install
```

2. Create environment file:
```bash
cp .env.example .env
```

3. Edit `.env` file with your configuration (optional):
```
PORT=3000
NODE_ENV=development
```

### Running the Application

**Development mode (with hot reload):**
```bash
npm run dev
```

**Production mode:**
```bash
npm start
```

The server will start on `http://localhost:3000` (or your configured PORT).

## API Endpoints

- `GET /` - Welcome message with available endpoints
- `GET /health` - Health check endpoint
- `GET /api` - Sample API endpoint

## Project Structure

```
serverpost/
├── server.js          # Main application file
├── package.json       # Dependencies and scripts
├── .env.example       # Example environment variables
├── .gitignore        # Git ignore rules
└── README.md         # This file
```

## Adding Routes

To add new routes, edit `server.js` or create a separate routes folder:

```javascript
app.get('/api/users', (req, res) => {
  res.json({ users: [] });
});
```

## License

ISC
