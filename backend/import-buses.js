const mongoose = require('mongoose');
const csv = require('csvtojson');
const Bus = require('./models/Bus');

async function importBuses() {
  try {
    await mongoose.connect('mongodb+srv://rikupurkait2003_db_user:LqWFkuAXQwdC0h5e@cluster0.gqmtzwx.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0', {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });

    console.log('Connected to MongoDB');

    // Convert CSV to JSON array
    const buses = await csv().fromFile('small_bus_dataset_with_type.csv');

    // Optional: clear existing data
    await Bus.deleteMany({});

    // Insert all bus documents
    await Bus.insertMany(buses);

    console.log('Bus data imported successfully');
    mongoose.disconnect();
  } catch (error) {
    console.error('Error importing buses:', error);
    mongoose.disconnect();
  }
}

importBuses();
