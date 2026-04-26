require('dotenv').config({ override: true });
const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const qrcode = require('qrcode');
const nodemailer = require('nodemailer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_key';

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname)); 

// --- Email Setup (Real SMTP) ---
let transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.ethereal.email',
    port: process.env.SMTP_PORT || 587,
    secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
    },
});

// Fallback to Ethereal if real credentials are not provided
console.log("USING SMTP USER:", process.env.SMTP_USER);
if (!process.env.SMTP_USER) {
    console.log("No real SMTP credentials found. Falling back to Ethereal Email.");
    nodemailer.createTestAccount().then((testAccount) => {
        transporter = nodemailer.createTransport({
            host: "smtp.ethereal.email",
            port: 587,
            secure: false,
            auth: {
                user: testAccount.user,
                pass: testAccount.pass,
            },
        });
    });
} else {
    console.log("Real SMTP configured.");
}

// --- Middleware ---
function verifyToken(req, res, next) {
    const token = req.headers['authorization'];
    if (!token) return res.status(403).json({ error: 'No token provided' });

    jwt.verify(token.split(' ')[1], JWT_SECRET, (err, decoded) => {
        if (err) return res.status(401).json({ error: 'Unauthorized' });
        req.userId = decoded.id;
        req.userRole = decoded.role;
        next();
    });
}

function verifyPlanner(req, res, next) {
    if (req.userRole !== 'planner') {
        return res.status(403).json({ error: 'Require Planner Role' });
    }
    next();
}

// --- Auth Endpoints ---
app.post('/api/auth/register', async (req, res) => {
    const { name, email, password, role } = req.body;
    const userRole = role === 'planner' ? 'planner' : 'user';

    try {
        const { rows } = await pool.query('SELECT email FROM users WHERE email = $1', [email]);
        if (rows.length > 0) return res.status(400).json({ error: 'Email already exists' });

        const hashedPassword = bcrypt.hashSync(password, 8);
        await pool.query(
            `INSERT INTO users (name, email, password, role) VALUES ($1, $2, $3, $4)`,
            [name, email, hashedPassword, userRole]
        );
        res.json({ message: 'User registered successfully!' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        if (rows.length === 0) return res.status(404).json({ error: 'User not found' });

        const user = rows[0];
        const passwordIsValid = bcrypt.compareSync(password, user.password);
        if (!passwordIsValid) return res.status(401).json({ token: null, error: 'Invalid Password' });

        const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: 86400 }); // 24 hours
        res.status(200).json({
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            token: token
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/auth/me', verifyToken, async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT id, name, email, role FROM users WHERE id = $1', [req.userId]);
        if (rows.length === 0) return res.status(404).json({ error: 'User not found' });
        res.status(200).json(rows[0]);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/auth/forgot-password', async (req, res) => {
    const { email } = req.body;
    try {
        const { rows } = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
        if (rows.length === 0) return res.status(404).json({ error: 'User not found' });

        const user = rows[0];
        const token = crypto.randomBytes(32).toString('hex');
        
        await pool.query('UPDATE users SET reset_token = $1 WHERE id = $2', [token, user.id]);

        const resetUrl = `http://localhost:${PORT}/#reset-password?token=${token}`;
        await transporter.sendMail({
            from: process.env.SMTP_USER || '"Event Manager" <noreply@eventmanager.com>',
            to: email,
            subject: "Password Reset Request",
            html: `
                <h2>Password Reset Request</h2>
                <p>You requested a password reset. Click the link below to reset your password:</p>
                <a href="${resetUrl}">Reset Password</a>
            `
        });
        res.json({ message: 'Password reset link sent to your email.' });
    } catch (err) {
        console.error("Error sending reset email", err);
        res.status(500).json({ error: err.message || 'Failed to send reset email.' });
    }
});

app.post('/api/auth/reset-password', async (req, res) => {
    const { token, newPassword } = req.body;
    try {
        const { rows } = await pool.query('SELECT id FROM users WHERE reset_token = $1', [token]);
        if (rows.length === 0) return res.status(400).json({ error: 'Invalid or expired token.' });

        const user = rows[0];
        const hashedPassword = bcrypt.hashSync(newPassword, 8);
        await pool.query('UPDATE users SET password = $1, reset_token = NULL WHERE id = $2', [hashedPassword, user.id]);
        
        res.json({ message: 'Password has been reset successfully.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- API Endpoints ---

// Get all events
app.get('/api/events', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT * FROM events ORDER BY date ASC');
        res.json({ events: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Get a single event
app.get('/api/events/:id', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT * FROM events WHERE id = $1', [req.params.id]);
        if (rows.length === 0) return res.status(404).json({ error: 'Event not found' });
        res.json({ event: rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Create an event (Planner only)
app.post('/api/events', verifyToken, verifyPlanner, async (req, res) => {
    const { title, description, date, location, capacity } = req.body;
    try {
        const result = await pool.query(
            `INSERT INTO events (title, description, date, location, capacity) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
            [title, description, date, location, capacity]
        );
        res.json({ id: result.rows[0].id, message: 'Event created successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Update an event (Planner only)
app.put('/api/events/:id', verifyToken, verifyPlanner, async (req, res) => {
    const { title, description, date, location, capacity } = req.body;
    try {
        const result = await pool.query(
            `UPDATE events SET title = $1, description = $2, date = $3, location = $4, capacity = $5 WHERE id = $6`,
            [title, description, date, location, capacity, req.params.id]
        );
        if (result.rowCount === 0) return res.status(404).json({ error: 'Event not found' });
        res.json({ message: 'Event updated successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Delete an event (Planner only)
app.delete('/api/events/:id', verifyToken, verifyPlanner, async (req, res) => {
    try {
        // With ON DELETE CASCADE in Postgres, deleting the event deletes tickets automatically.
        const result = await pool.query(`DELETE FROM events WHERE id = $1`, [req.params.id]);
        if (result.rowCount === 0) return res.status(404).json({ error: 'Event not found' });
        res.json({ message: 'Event and associated tickets deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Book a ticket (Requires Auth)
app.post('/api/tickets/book', verifyToken, async (req, res) => {
    const { event_id, attendee_name, attendee_email } = req.body;
    
    try {
        const eventRes = await pool.query(
            `SELECT capacity, (SELECT count(*) FROM tickets WHERE event_id = $1) as booked FROM events WHERE id = $2`, 
            [event_id, event_id]
        );
        
        if (eventRes.rows.length === 0) return res.status(404).json({ error: 'Event not found' });
        const event = eventRes.rows[0];
        
        if (event.capacity && parseInt(event.booked) >= event.capacity) {
            return res.status(400).json({ error: 'Event is at full capacity' });
        }

        const ticketId = crypto.randomUUID();
        // Determine protocol and host automatically for checkin URL or hardcode if needed
        // For Cloud Run, req.get('host') will include the public URL
        const host = req.get('host');
        const protocol = req.protocol || 'http';
        const checkinUrl = `${protocol}://${host}/api/tickets/checkin/${ticketId}`;

        const qrCodeDataUrl = await qrcode.toDataURL(checkinUrl);
        const qrBase64 = qrCodeDataUrl.split("base64,")[1];

        await pool.query(
            `INSERT INTO tickets (id, event_id, user_id, attendee_name, attendee_email, qr_code_url) VALUES ($1, $2, $3, $4, $5, $6)`,
            [ticketId, event_id, req.userId, attendee_name, attendee_email, qrCodeDataUrl]
        );

        try {
            let info = await transporter.sendMail({
                from: process.env.SMTP_USER || '"Event Manager" <noreply@eventmanager.com>',
                to: attendee_email,
                subject: "Your Event Ticket",
                html: `
                    <h1>Hello ${attendee_name},</h1>
                    <p>Your ticket for the event has been booked successfully!</p>
                    <p>Ticket ID: <b>${ticketId}</b></p>
                    <p>Please present the QR code below at the entrance:</p>
                    <img src="cid:qrcode" alt="Ticket QR Code" />
                `,
                attachments: [{
                    filename: 'qrcode.png',
                    content: qrBase64,
                    encoding: 'base64',
                    cid: 'qrcode'
                }]
            });
            console.log("Message sent: %s", info.messageId);
        } catch(emailErr) {
            console.error("Error sending email", emailErr);
        }

        res.json({ message: 'Ticket booked successfully', ticketId: ticketId });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Get attendees for an event (Planner only)
app.get('/api/events/:id/attendees', verifyToken, verifyPlanner, async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT id, attendee_name, attendee_email, status, created_at FROM tickets WHERE event_id = $1 ORDER BY created_at DESC`, 
            [req.params.id]
        );
        res.json({ attendees: rows });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Check-in a ticket (Planner only)
app.post('/api/tickets/checkin/:ticketId', verifyToken, verifyPlanner, async (req, res) => {
    const { ticketId } = req.params;
    try {
        const { rows } = await pool.query(`SELECT status FROM tickets WHERE id = $1`, [ticketId]);
        if (rows.length === 0) return res.status(404).json({ error: 'Ticket not found' });
        
        if (rows[0].status === 'Checked In') {
            return res.status(400).json({ error: 'Ticket has already been checked in' });
        }

        await pool.query(`UPDATE tickets SET status = 'Checked In' WHERE id = $1`, [ticketId]);
        res.json({ message: 'Check-in successful' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
