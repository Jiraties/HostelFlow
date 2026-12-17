// Run explicitly with pnpm --dir api exec node tests/readIndexes.benchmark.cjs.
// All indexes exist only inside this synthetic, disposable database.
const { MongoMemoryServer } = require("mongodb-memory-server");
const { MongoClient } = require("mongoose").mongo;

async function measure(label, cursor) {
  const { executionStats: stats } = await cursor.explain("executionStats");
  console.log(label, {
    returned: stats.nReturned,
    documents: stats.totalDocsExamined,
    keys: stats.totalKeysExamined,
  });
}

async function benchmark() {
  const server = await MongoMemoryServer.create();
  const client = new MongoClient(server.getUri());
  try {
    const db = client.db("synthetic_index_benchmark");
    const activities = db.collection("activities");
    const bookings = db.collection("bookings");
    const day = (index) => new Date(Date.UTC(2030, 0, index));
    await activities.insertMany(Array.from({ length: 20000 }, (_, i) => ({
      timestamp: new Date(i * 60000),
    })));
    const latest = () => activities.find().sort({ timestamp: -1 }).limit(20);
    await measure("Recent before", latest());
    await activities.createIndex({ timestamp: -1 });
    await measure("Recent after", latest());

    await bookings.insertMany(Array.from({ length: 5000 }, (_, i) => ({
      checkIn: day(i % 365),
      checkOut: day(i % 365 + 3),
      status: i % 17 === 0 ? "checkedIn" : i % 13 === 0 ? "booked" : "checkedOut",
    })));
    await bookings.createIndex({ checkIn: 1, checkOut: 1 });
    for (const [field, status] of [["checkIn", "booked"], ["checkOut", "checkedIn"]]) {
      const bounds = { $gte: day(330), $lt: day(360) };
      const overdue = () => bookings.find({ status, [field]: bounds });
      await measure(field + " baseline", overdue());
      for (const index of [{ status: 1, [field]: 1 }, { [field]: 1, status: 1 }]) {
        const name = await bookings.createIndex(index);
        await measure(name, overdue().hint(name));
        await bookings.dropIndex(name);
      }
    }
  } finally {
    await client.close();
    await server.stop();
  }
}

benchmark().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
