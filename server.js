const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const app = express();

app.use(cors());
app.use(express.json());

const MONGO_URI = process.env.MONGO_URI;

mongoose.connect(MONGO_URI)
  .then(() => console.log('✅ Connected to MongoDB'))
  .catch(err => console.error('❌ DB Error:', err));

const UserSchema = new mongoose.Schema({
    telegramId: { type: String, unique: true },
    balance: { type: Number, default: 1000 },
    nft: { type: [Number], default: [0] },
    ore: { type: Number, default: 0 }
});
const User = mongoose.model('User', UserSchema);

const ADMIN_ID = '5669300902';

app.post('/api/login', async (req, res) => {
    const { telegramId } = req.body;
    let user = await User.findOne({ telegramId });
    if (!user) {
        let startBalance = (telegramId === ADMIN_ID) ? 1000000 : 1000;
        user = new User({ telegramId, balance: startBalance });
        await user.save();
    }
    res.json(user);
});

app.post('/api/updateBalance', async (req, res) => {
    const { telegramId, amount } = req.body;
    let user = await User.findOne({ telegramId });
    if (user) {
        user.balance += amount;
        if (user.balance < 0) user.balance = 0;
        await user.save();
    }
    res.json(user);
});

app.post('/api/loseToAdmin', async (req, res) => {
    const { telegramId, amount } = req.body;
    let user = await User.findOne({ telegramId });
    if (user) {
        user.balance -= amount;
        if (user.balance < 0) user.balance = 0;
        await user.save();
    }
    let admin = await User.findOne({ telegramId: ADMIN_ID });
    if (admin) {
        admin.balance += amount;
        await admin.save();
    }
    res.json({ success: true });
});

app.post('/api/buyNFT', async (req, res) => {
    const { telegramId, nftId, price } = req.body;
    let user = await User.findOne({ telegramId });
    if (user && user.balance >= price && !user.nft.includes(nftId)) {
        user.balance -= price;
        user.nft.push(nftId);
        await user.save();
    }
    res.json(user);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
