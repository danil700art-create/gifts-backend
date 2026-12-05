const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const { Telegraf } = require('telegraf');

const app = express();
app.use(cors());
app.use(express.json());

// === НАСТРОЙКИ ===
const MONGO_URI = process.env.MONGO_URI;
const BOT_TOKEN = process.env.BOT_TOKEN; // Токен вашего бота из BotFather
const ADMIN_ID = '5669300902'; // ВАШ ID

// === ПОДКЛЮЧЕНИЕ К БАЗЕ (С ЗАЩИТОЙ ОТ ПАДЕНИЙ) ===
mongoose.connect(MONGO_URI)
  .then(() => console.log('✅ Connected to MongoDB'))
  .catch(err => console.error('❌ DB Error:', err.message));

// Обработка ошибок подключения, чтобы сервер не выключался
mongoose.connection.on('error', err => {
  console.error('❌ DB Connection Error:', err.message);
});

// === СХЕМА ИГРОКА ===
const UserSchema = new mongoose.Schema({
    telegramId: { type: String, unique: true },
    balance: { type: Number, default: 1000 },
    nft: { type: [Number], default: [0] },
    ore: { type: Number, default: 0 }
});
const User = mongoose.model('User', UserSchema);

// === TELEGRAM БОТ (ДЛЯ ПЛАТЕЖЕЙ) ===
const bot = new Telegraf(BOT_TOKEN);

// === API ДЛЯ САЙТА ===

// 1. Вход в игру / Получение данных
app.post('/api/login', async (req, res) => {
    try {
        const { telegramId } = req.body;
        let user = await User.findOne({ telegramId });
        if (!user) {
            let startBalance = (telegramId === ADMIN_ID) ? 1000000 : 1000;
            user = new User({ telegramId, balance: startBalance });
            await user.save();
        }
        res.json(user);
    } catch (e) {
        console.error('Login Error:', e.message);
        res.status(500).json({ error: 'Ошибка сервера при входе' });
    }
});

// 2. Обновление баланса (выигрыш/проигрыш)
app.post('/api/updateBalance', async (req, res) => {
    try {
        const { telegramId, amount } = req.body;
        let user = await User.findOne({ telegramId });
        if (user) {
            user.balance += amount;
            if (user.balance < 0) user.balance = 0;
            await user.save();
        }
        res.json(user);
    } catch (e) {
        console.error('Update Balance Error:', e.message);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// 3. Перевод проигрыша Админу
app.post('/api/loseToAdmin', async (req, res) => {
    try {
        const { telegramId, amount } = req.body;
        
        // Списываем у игрока
        let user = await User.findOne({ telegramId });
        if (user) {
            user.balance -= amount;
            if (user.balance < 0) user.balance = 0;
            await user.save();
        }
        
        // Начисляем админу
        let admin = await User.findOne({ telegramId: ADMIN_ID });
        if (admin) {
            admin.balance += amount;
            await admin.save();
        }
        res.json({ success: true });
    } catch (e) {
        console.error('Lose To Admin Error:', e.message);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// 4. Покупка NFT
app.post('/api/buyNFT', async (req, res) => {
    try {
        const { telegramId, nftId, price } = req.body;
        let user = await User.findOne({ telegramId });
        if (user && user.balance >= price && !user.nft.includes(nftId)) {
            user.balance -= price;
            user.nft.push(nftId);
            await user.save();
        }
        res.json(user);
    } catch (e) {
        console.error('Buy NFT Error:', e.message);
        res.status(500).json({ error: 'Ошибка сервера' });
    }
});

// 5. Создание счета на оплату (Telegram Stars)
app.post('/api/deposit', async (req, res) => {
    try {
        const { telegramId, amount } = req.body;
        
        if (amount < 150) {
            return res.status(400).json({ error: 'Минимальная сумма - 150 звезд' });
        }

        // Проверка, что бот настроен
        if (!BOT_TOKEN) {
            return res.status(500).json({ error: 'Бот не настроен на сервере' });
        }

        const invoice = await bot.telegram.createInvoiceLink({
            title: `Пополнение на ${amount} ⭐`,
            description: `Покупка ${amount} игровых звезд для GiftsMatrix`,
            payload: `deposit_${telegramId}_${amount}`,
            provider_token: '', // Для звезд это поле пустое
            currency: 'XTR', // XTR - это код звезд Telegram
            prices: [{ label: `Пополнение`, amount: amount }]
        });
        
        res.json({ invoice_link: invoice });
    } catch (e) {
        console.error('Deposit Error:', e.message);
        res.status(500).json({ error: 'Ошибка создания счета: ' + e.message });
    }
});

// === ОБРАБОТКА ПЛАТЕЖЕЙ ОТ TELEGRAM ===
bot.on('pre_checkout_query', (ctx) => ctx.answerPreCheckoutQuery(true));

bot.on('successful_payment', async (ctx) => {
    try {
        const payload = ctx.message.successful_payment.invoice_payload; 
        const parts = payload.split('_');
        const telegramId = parts[1];
        const amount = parseInt(parts[2]);

        let user = await User.findOne({ telegramId });
        if (user) {
            user.balance += amount;
            await user.save();
            console.log(`💰 Пользователь ${telegramId} купил ${amount} звезд.`);
        }
    } catch (e) {
        console.error('Payment Process Error:', e.message);
    }
});

// Запуск бота (с защитой)
if (BOT_TOKEN) {
    bot.launch().then(() => console.log('🤖 Bot started'));
} else {
    console.log('⚠️ BOT_TOKEN не задан. Бот не запущен. Платежи не работают.');
}

// === ЗАПУСК СЕРВЕРА ===
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
