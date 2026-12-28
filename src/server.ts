import http from "http";
import dotenv from "dotenv";
import app from "./app.js";
import { AppDataSource } from "./config/data-source.js";
import { initSocket } from "./config/socket.js";

dotenv.config();

const PORT = Number(process.env.PORT) || 5000;
const server = http.createServer(app);

initSocket(server);

AppDataSource.initialize()
  .then(() => {
    console.log(" Supabase PostgreSQL connected via TypeORM");
    server.listen(PORT, () => {
      console.log(` Server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error(" Database connection failed:", err);
    process.exit(1);
  });