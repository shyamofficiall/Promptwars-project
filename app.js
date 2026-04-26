const API_BASE = 'http://localhost:3000/api';

const app = {
    currentEventId: null,
    token: localStorage.getItem('token') || null,
    user: JSON.parse(localStorage.getItem('user')) || null,

    // Navigation and Routing
    navigate: function(viewId) {
        document.querySelectorAll('.view').forEach(el => el.classList.remove('active'));
        document.getElementById(`view-${viewId}`).classList.add('active');

        this.updateUI();

        if (viewId === 'home') {
            this.loadEvents();
        } else if (viewId === 'login' || viewId === 'register' || viewId === 'forgot-password') {
            if (this.token) {
                this.navigate('home'); // already logged in
            }
        }
    },

    showToast: function(message, type = 'success') {
        const toast = document.getElementById('toast');
        toast.textContent = message;
        toast.className = `toast show ${type}`;
        setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    },

    updateUI: function() {
        const navLogin = document.getElementById('nav-login');
        const navReg = document.getElementById('nav-register');
        const navProfile = document.getElementById('nav-profile');
        const navLogout = document.getElementById('nav-logout');
        const navCreate = document.getElementById('nav-create-event');

        if (this.token && this.user) {
            navLogin.classList.add('hidden');
            navReg.classList.add('hidden');
            navProfile.classList.remove('hidden');
            navLogout.classList.remove('hidden');
            navProfile.textContent = `Hello, ${this.user.name} (${this.user.role})`;

            if (this.user.role === 'planner') {
                navCreate.classList.remove('hidden');
            } else {
                navCreate.classList.add('hidden');
            }
        } else {
            navLogin.classList.remove('hidden');
            navReg.classList.remove('hidden');
            navProfile.classList.add('hidden');
            navLogout.classList.add('hidden');
            navCreate.classList.add('hidden');
        }
    },

    // Auth Calls
    register: async function(e) {
        e.preventDefault();
        const payload = {
            name: document.getElementById('reg-name').value,
            email: document.getElementById('reg-email').value,
            password: document.getElementById('reg-password').value,
            role: document.getElementById('reg-role').value,
        };

        try {
            const res = await fetch(`${API_BASE}/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            
            if (!res.ok) throw new Error(data.error);
            this.showToast('Registered successfully! Please login.');
            this.navigate('login');
        } catch(err) {
            this.showToast(err.message, 'error');
        }
    },

    login: async function(e) {
        e.preventDefault();
        const payload = {
            email: document.getElementById('login-email').value,
            password: document.getElementById('login-password').value,
        };

        try {
            const res = await fetch(`${API_BASE}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            
            if (!res.ok) throw new Error(data.error);
            
            this.token = data.token;
            this.user = { id: data.id, name: data.name, email: data.email, role: data.role };
            localStorage.setItem('token', this.token);
            localStorage.setItem('user', JSON.stringify(this.user));
            
            this.showToast('Logged in successfully!');
            document.getElementById('login-form').reset();
            this.navigate('home');
        } catch(err) {
            this.showToast(err.message, 'error');
        }
    },

    logout: function() {
        this.token = null;
        this.user = null;
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        this.showToast('Logged out');
        this.navigate('home');
    },

    forgotPassword: async function(e) {
        e.preventDefault();
        const email = document.getElementById('forgot-email').value;
        const btn = e.target.querySelector('button');
        btn.disabled = true;
        btn.textContent = 'Sending...';

        try {
            const res = await fetch(`${API_BASE}/auth/forgot-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            
            this.showToast(data.message);
            document.getElementById('forgot-password-form').reset();
            this.navigate('login');
        } catch(err) {
            this.showToast(err.message, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Send Reset Link';
        }
    },

    resetPassword: async function(e) {
        e.preventDefault();
        const token = document.getElementById('reset-token').value;
        const newPassword = document.getElementById('reset-new-password').value;

        try {
            const res = await fetch(`${API_BASE}/auth/reset-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, newPassword })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            
            this.showToast(data.message);
            document.getElementById('reset-password-form').reset();
            window.location.hash = ''; // clear hash
            this.navigate('login');
        } catch(err) {
            this.showToast(err.message, 'error');
        }
    },

    getAuthHeaders: function() {
        return {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.token}`
        };
    },

    // API Calls
    loadEvents: async function() {
        try {
            const res = await fetch(`${API_BASE}/events`);
            const data = await res.json();
            const grid = document.getElementById('events-grid');
            grid.innerHTML = '';

            if (data.events.length === 0) {
                grid.innerHTML = '<p style="color: var(--text-muted); grid-column: 1/-1; text-align: center;">No events found.</p>';
                return;
            }

            data.events.forEach(event => {
                const date = new Date(event.date).toLocaleDateString('en-US', {
                    weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute:'2-digit'
                });

                const card = document.createElement('div');
                card.className = 'event-card glass-panel';
                
                let adminControls = '';
                if (this.user && this.user.role === 'planner') {
                    adminControls = `
                        <div style="display: flex; gap: 0.5rem; margin-top: 0.5rem;">
                            <button class="btn-secondary" style="flex: 1; padding: 0.5rem; background: rgba(99, 102, 241, 0.2);" onclick="app.loadEditEvent(${event.id})">✏️ Edit</button>
                            <button class="btn-secondary" style="flex: 1; padding: 0.5rem; background: rgba(239, 68, 68, 0.2);" onclick="app.deleteEvent(${event.id})">🗑️ Delete</button>
                        </div>
                        <button class="btn-secondary" style="margin-top: 0.5rem; background: rgba(236, 72, 153, 0.2);" onclick="app.directViewAttendees(${event.id})">⚙️ Manage Attendees</button>
                    `;
                }

                card.innerHTML = `
                    <h3>${event.title}</h3>
                    <div class="event-meta">
                        <span>📅 ${date}</span>
                        <span>📍 ${event.location}</span>
                        <span>👥 Capacity: ${event.capacity}</span>
                    </div>
                    <p style="margin-bottom: 1.5rem; color: var(--text-muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">${event.description}</p>
                    <div style="margin-top: auto; display: flex; flex-direction: column;">
                        <button class="btn-secondary" onclick="app.viewEventDetails(${event.id})">View Details</button>
                        ${adminControls}
                    </div>
                `;
                grid.appendChild(card);
            });
        } catch (error) {
            console.error(error);
            this.showToast('Failed to load events', 'error');
        }
    },

    createEvent: async function(e) {
        e.preventDefault();
        const payload = {
            title: document.getElementById('event-title').value,
            description: document.getElementById('event-description').value,
            date: document.getElementById('event-date').value,
            location: document.getElementById('event-location').value,
            capacity: parseInt(document.getElementById('event-capacity').value)
        };

        try {
            const res = await fetch(`${API_BASE}/events`, {
                method: 'POST',
                headers: this.getAuthHeaders(),
                body: JSON.stringify(payload)
            });
            const data = await res.json();

            if (!res.ok) throw new Error(data.error);
            
            this.showToast('Event created successfully!');
            document.getElementById('create-event-form').reset();
            this.navigate('home');
        } catch (error) {
            this.showToast(error.message, 'error');
        }
    },

    loadEditEvent: async function(eventId) {
        try {
            const res = await fetch(`${API_BASE}/events/${eventId}`);
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            const event = data.event;
            document.getElementById('edit-event-id').value = event.id;
            document.getElementById('edit-event-title').value = event.title;
            document.getElementById('edit-event-description').value = event.description;
            document.getElementById('edit-event-date').value = event.date;
            document.getElementById('edit-event-location').value = event.location;
            document.getElementById('edit-event-capacity').value = event.capacity;

            this.navigate('edit');
        } catch (error) {
            this.showToast('Failed to load event data', 'error');
        }
    },

    updateEvent: async function(e) {
        e.preventDefault();
        const eventId = document.getElementById('edit-event-id').value;
        const payload = {
            title: document.getElementById('edit-event-title').value,
            description: document.getElementById('edit-event-description').value,
            date: document.getElementById('edit-event-date').value,
            location: document.getElementById('edit-event-location').value,
            capacity: parseInt(document.getElementById('edit-event-capacity').value)
        };

        try {
            const res = await fetch(`${API_BASE}/events/${eventId}`, {
                method: 'PUT',
                headers: this.getAuthHeaders(),
                body: JSON.stringify(payload)
            });
            const data = await res.json();

            if (!res.ok) throw new Error(data.error);
            
            this.showToast('Event updated successfully!');
            this.navigate('home');
        } catch (error) {
            this.showToast(error.message, 'error');
        }
    },

    deleteEvent: async function(eventId) {
        if (!confirm("Are you sure you want to delete this event? This will also delete all associated booked tickets!")) {
            return;
        }

        try {
            const res = await fetch(`${API_BASE}/events/${eventId}`, {
                method: 'DELETE',
                headers: this.getAuthHeaders()
            });
            const data = await res.json();

            if (!res.ok) throw new Error(data.error);
            
            this.showToast('Event deleted successfully!');
            this.loadEvents(); // Reload grid
        } catch (error) {
            this.showToast(error.message, 'error');
        }
    },

    viewEventDetails: async function(eventId) {
        this.currentEventId = eventId;
        try {
            const res = await fetch(`${API_BASE}/events/${eventId}`);
            const data = await res.json();
            
            if (!res.ok) throw new Error(data.error);

            const event = data.event;
            const date = new Date(event.date).toLocaleDateString('en-US', {
                weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute:'2-digit'
            });

            const content = document.getElementById('event-details-content');
            content.innerHTML = `
                <div class="event-details-header">
                    <h2>${event.title}</h2>
                </div>
                <div class="event-details-info">
                    <p style="margin-bottom: 1rem;">${event.description}</p>
                    <p><strong>Date & Time:</strong> ${date}</p>
                    <p><strong>Location:</strong> ${event.location}</p>
                    <p><strong>Capacity:</strong> ${event.capacity}</p>
                </div>
            `;

            document.getElementById('book-event-id').value = eventId;
            document.getElementById('booking-success').classList.add('hidden');
            
            const form = document.getElementById('book-ticket-form');
            const msg = document.getElementById('booking-login-msg');
            const adminBtn = document.getElementById('btn-view-admin');

            if (!this.token) {
                form.classList.add('hidden');
                msg.classList.remove('hidden');
            } else {
                form.classList.remove('hidden');
                msg.classList.add('hidden');
                
                // Pre-fill user data
                document.getElementById('attendee-name').value = this.user.name;
                document.getElementById('attendee-email').value = this.user.email;
            }

            if (this.user && this.user.role === 'planner') {
                adminBtn.classList.remove('hidden');
            } else {
                adminBtn.classList.add('hidden');
            }

            this.navigate('details');
        } catch (error) {
            this.showToast(error.message, 'error');
        }
    },

    bookTicket: async function(e) {
        e.preventDefault();
        if (!this.token) return this.showToast('You must be logged in', 'error');

        const eventId = document.getElementById('book-event-id').value;
        const payload = {
            event_id: eventId,
            attendee_name: document.getElementById('attendee-name').value,
            attendee_email: document.getElementById('attendee-email').value
        };

        const btn = e.target.querySelector('button');
        btn.disabled = true;
        btn.textContent = 'Booking...';

        try {
            const res = await fetch(`${API_BASE}/tickets/book`, {
                method: 'POST',
                headers: this.getAuthHeaders(),
                body: JSON.stringify(payload)
            });
            const data = await res.json();

            if (!res.ok) throw new Error(data.error || 'Failed to book ticket');

            document.getElementById('book-ticket-form').classList.add('hidden');
            document.getElementById('booking-success').classList.remove('hidden');
            this.showToast('Ticket booked! Check email for QR code.');
        } catch (error) {
            this.showToast(error.message, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Confirm Booking';
        }
    },

    directViewAttendees: function(eventId) {
        this.currentEventId = eventId;
        this.viewAttendees();
    },

    viewAttendees: async function() {
        if (!this.currentEventId || !this.user || this.user.role !== 'planner') return;
        
        try {
            const [eventRes, attendeesRes] = await Promise.all([
                fetch(`${API_BASE}/events/${this.currentEventId}`),
                fetch(`${API_BASE}/events/${this.currentEventId}/attendees`, { headers: this.getAuthHeaders() })
            ]);
            
            const eventData = await eventRes.json();
            const attendeesData = await attendeesRes.json();

            if (!attendeesRes.ok) throw new Error(attendeesData.error);

            const stats = document.getElementById('attendee-stats');
            stats.innerHTML = `
                <p><strong>Event:</strong> ${eventData.event.title}</p>
                <p><strong>Total Booked:</strong> ${attendeesData.attendees.length} / ${eventData.event.capacity}</p>
            `;

            const tbody = document.getElementById('attendees-list');
            tbody.innerHTML = '';
            
            attendeesData.attendees.forEach(attendee => {
                const tr = document.createElement('tr');
                const isCheckedIn = attendee.status === 'Checked In';
                const statusClass = isCheckedIn ? 'status-checkedin' : 'status-booked';
                
                tr.innerHTML = `
                    <td>${attendee.attendee_name}</td>
                    <td>${attendee.attendee_email}</td>
                    <td style="font-family: monospace; font-size: 0.9em;">${attendee.id.substring(0,8)}...</td>
                    <td><span class="status-badge ${statusClass}">${attendee.status}</span></td>
                    <td>
                        <button class="btn-secondary" style="padding: 0.3rem 0.6rem; font-size: 0.8rem;" 
                            onclick="app.checkin('${attendee.id}')" ${isCheckedIn ? 'disabled style="opacity: 0.5; cursor: not-allowed;"' : ''}>
                            Check In
                        </button>
                    </td>
                `;
                tbody.appendChild(tr);
            });

            this.navigate('attendees');
        } catch (error) {
            this.showToast('Failed to load attendees: ' + error.message, 'error');
        }
    },

    checkin: async function(ticketId) {
        try {
            const res = await fetch(`${API_BASE}/tickets/checkin/${ticketId}`, { 
                method: 'POST',
                headers: this.getAuthHeaders()
            });
            const data = await res.json();
            
            if (!res.ok) throw new Error(data.error);
            
            this.showToast('Successfully checked in!');
            this.viewAttendees(); // Refresh list
        } catch (error) {
            this.showToast(error.message, 'error');
        }
    },

    manualCheckin: function() {
        const input = document.getElementById('manual-ticket-id');
        const ticketId = input.value.trim();
        if (!ticketId) {
            this.showToast('Please enter a ticket ID', 'error');
            return;
        }
        this.checkin(ticketId);
        input.value = '';
    }
};

// Event Listeners Initialization
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('create-event-form').addEventListener('submit', app.createEvent.bind(app));
    document.getElementById('edit-event-form').addEventListener('submit', app.updateEvent.bind(app));
    document.getElementById('book-ticket-form').addEventListener('submit', app.bookTicket.bind(app));
    document.getElementById('login-form').addEventListener('submit', app.login.bind(app));
    document.getElementById('register-form').addEventListener('submit', app.register.bind(app));
    document.getElementById('forgot-password-form').addEventListener('submit', app.forgotPassword.bind(app));
    document.getElementById('reset-password-form').addEventListener('submit', app.resetPassword.bind(app));
    
    // Check URL Hash for reset token
    if (window.location.hash.startsWith('#reset-password')) {
        const urlParams = new URLSearchParams(window.location.hash.split('?')[1]);
        const token = urlParams.get('token');
        if (token) {
            document.getElementById('reset-token').value = token;
            app.updateUI();
            app.navigate('reset-password');
            return; // skip home load
        }
    }
    
    // Initial load
    app.updateUI();
    app.navigate('home');
});
