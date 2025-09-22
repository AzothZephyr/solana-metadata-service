import dotenv from 'dotenv';
import express, { Express, Request, Response } from 'express';
import metadataRouter from './api/metadata';

dotenv.config();

const app: Express = express();
const port = process.env.PORT || 3000;

app.use(express.json());

app.get('/', (req: Request, res: Response) => {
  res.send('');
});

app.use('/metadata', metadataRouter);

app.listen(port, () => {
  console.log(`server is running at http://localhost:${port}`);
});