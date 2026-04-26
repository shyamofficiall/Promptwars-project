const { Pool } = require('pg');

// If deploying to Cloud Run, Cloud SQL connects via Unix sockets.
// If DB_HOST starts with /cloudsql, we assume Unix socket connection.
let poolConfig = {};

if (process.env.DB_HOST && process.env.DB_HOST.startsWith('/cloudsql')) {
    poolConfig = {
        host: process.env.DB_HOST,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
    };
} else {
    // Standard TCP connection (local dev or traditional hosting)
    poolConfig = {
        host: process.env.DB_HOST || 'localhost',
        port: process.env.DB_PORT || 5432,
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || 'postgres',
        database: process.env.DB_NAME || 'events_db',
    };
}

const pool = new Pool(poolConfig);

// Initialize database tables
const initDB = async () => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                email VARCHAR(255) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                role VARCHAR(50) DEFAULT 'user',
                reset_token TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS events (
                id SERIAL PRIMARY KEY,
                title VARCHAR(255) NOT NULL,
                description TEXT,
                date TIMESTAMP NOT NULL,
                location VARCHAR(255) NOT NULL,
                capacity INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        await pool.query(`
            CREATE TABLE IF NOT EXISTS tickets (
                id VARCHAR(255) PRIMARY KEY,
                event_id INTEGER,
                user_id INTEGER,
                attendee_name VARCHAR(255) NOT NULL,
                attendee_email VARCHAR(255) NOT NULL,
                qr_code_url TEXT,
                status VARCHAR(50) DEFAULT 'Booked',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY(event_id) REFERENCES events(id) ON DELETE CASCADE,
                FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        `);
        console.log("Connected to the PostgreSQL database.");
    } catch (err) {
        console.error("Database connection error", err.stack);
    }
};

initDB();

module.exports = pool;
