const mongoose = require('mongoose');

const BusSchema = new mongoose.Schema({
  bus_id: String,
  route_no: String,
  source: String,
  destination: String,
  stops: [String],
  departure_time: String,
  arrival_time: String,
  capacity: Number,
  available_seats: Number,
  driver: String,
  fare: Number,
  bus_type: String,
});

const Bus = mongoose.model('Bus', BusSchema);
module.exports = Bus;
