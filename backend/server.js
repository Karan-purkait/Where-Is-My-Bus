require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const http = require('http');
const socketIo = require('socket.io');

const app = express();

app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = socketIo(server, { cors: { origin: "*" } });

// MongoDB connection
mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('MongoDB connected'))
  .catch(err => console.error(err));

// Mongoose Schemas

const UserSchema = new mongoose.Schema({
  username: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['driver'], default: 'driver' },
});

const BusSchema = new mongoose.Schema({
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  busNumber: { type: String, unique: true, required: true },
  routeNo: String,
  source: String,
  destination: String,
  stops: [String],
  departure_time: String,
  arrival_time: String,
  capacity: Number,
  available_seats: Number,
  fare: Number,
  bus_type: String,
});

const LocationSchema = new mongoose.Schema({
  busNumber: { type: String, required: true },
  lat: Number,
  lng: Number,
  timestamp: { type: Date, default: Date.now }
});

const User = mongoose.model('User', UserSchema);
const Bus = mongoose.model('Bus', BusSchema);
const Location = mongoose.model('Location', LocationSchema);

// Middleware: Auth
const authMiddleware = (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ msg: "No token" });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded.user;
    next();
  } catch (err) {
    res.status(401).json({ msg: "Invalid token" });
  }
};

// Driver registration
app.post('/api/drivers/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ msg: "Required" });

    let user = await User.findOne({ username });
    if (user) return res.status(400).json({ msg: "User exists" });

    const hashed = await bcrypt.hash(password, 10);
    user = new User({ username, password: hashed });
    await user.save();

    res.json({ msg: "Registered" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Server error" });
  }
});

// Driver login
app.post('/api/drivers/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username });
    if (!user) return res.status(400).json({ msg: "Invalid" });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ msg: "Invalid" });

    const payload = { user: { id: user.id, role: user.role } };
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '8h' });

    res.json({ token, user: { id: user.id, username: user.username } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Server error" });
  }
});

// Assign or update bus details by driver
app.post('/api/drivers/busnumber', authMiddleware, async (req, res) => {
  try {
    const {
      busNumber, routeNo, source, destination, stops, departure_time, arrival_time,
      capacity, available_seats, fare, bus_type
    } = req.body;

    if (!busNumber) return res.status(400).json({ msg: "Bus number required" });

    let bus = await Bus.findOne({ busNumber });

    if (bus) {
      if (!bus.driver.equals(req.user.id)) return res.status(400).json({ msg: "Bus already assigned to another driver" });

      // Update bus details if driver owns this bus
      bus.routeNo = routeNo || bus.routeNo;
      bus.source = source || bus.source;
      bus.destination = destination || bus.destination;
      if (stops) bus.stops = stops;
      bus.departure_time = departure_time || bus.departure_time;
      bus.arrival_time = arrival_time || bus.arrival_time;
      bus.capacity = capacity || bus.capacity;
      bus.available_seats = available_seats || bus.available_seats;
      bus.fare = fare || bus.fare;
      bus.bus_type = bus_type || bus.bus_type;

      await bus.save();
      res.json({ msg: "Bus updated", bus });
    } else {
      // Create and assign new bus to driver
      bus = new Bus({
        busNumber, driver: req.user.id, routeNo, source, destination, stops, departure_time,
        arrival_time, capacity, available_seats, fare, bus_type
      });
      await bus.save();
      res.json({ msg: "Bus assigned", bus });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Server error" });
  }
});

// Public: Get all buses with basic info
app.get('/api/buses', async (req, res) => {
  try {
    const buses = await Bus.find().lean();

    const transformed = buses.map(bus => ({
      busNumber: bus.busNumber,
      routeNo: bus.routeNo,
      routeName: `${bus.source} → ${bus.destination}`,
      stops: bus.stops,
      departure_time: bus.departure_time,
      arrival_time: bus.arrival_time,
      capacity: bus.capacity,
      available_seats: bus.available_seats,
      fare: bus.fare,
      bus_type: bus.bus_type,
      driver: bus.driver,
    }));

    res.json(transformed);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Public: Get bus details by busNumber
app.get('/api/bus/:busNumber', async (req, res) => {
  try {
    const bus = await Bus.findOne({ busNumber: req.params.busNumber }, '-__v').lean();
    if (!bus) return res.status(404).json({ msg: "Bus not found" });
    res.json(bus);
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Server error" });
  }
});

// WebSocket for live location updates from drivers
io.on('connection', (socket) => {
  socket.on('send-location', async (data) => {
    if (!data || !data.busNumber || !data.lat || !data.lng) return;

    try {
      const location = new Location({ busNumber: data.busNumber, lat: data.lat, lng: data.lng });
      await location.save();
      io.emit('location-update', data);
    } catch (err) {
      console.error('Location save error:', err);
    }
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
