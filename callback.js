// Serverless ortamda fetch global olarak mevcuttur veya package.json'daki 'node-fetch' kullanılır.

const CLIENT_ID = process.env.CLIENT_ID;
const CLIENT_SECRET = process.env.CLIENT_SECRET;
const DISCORD_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL;
const BASE_DISCORD_API = 'https://discord.com/api/v10';
const SCOPES = 'identify email guilds';

// Vercel, Serverless fonksiyonları için "module.exports" yapısını kullanır.
module.exports = async (request, response) => {
    
    // Yönlendirme URL'si (Vercel'de bu URL'yi Discord Developer Portal'a ekleyeceksiniz)
    // Örn: https://discord-oauth-vercel.vercel.app/api/callback
    const REDIRECT_URI = process.env.REDIRECT_URI; 

    // 1. Yetkilendirme Kodunu Al
    const code = request.query.code;

    if (!code) {
        // Hata durumunda veya kod yoksa
        response.status(400).send('Authorization code missing.');
        return;
    }

    // 2. Kullanıcının IP Adresini Yakala
    // Vercel'de IP adresi genellikle x-forwarded-for başlığından alınır.
    const ipAddress = request.headers['x-forwarded-for'] || request.socket.remoteAddress || 'IP Not Found'; 

    // 3. Access Token Almak İçin POST İsteği
    try {
        const tokenResponse = await fetch(`${BASE_DISCORD_API}/oauth2/token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                client_id: CLIENT_ID,
                client_secret: CLIENT_SECRET,
                grant_type: 'authorization_code',
                code: code,
                redirect_uri: REDIRECT_URI,
                scope: SCOPES
            }).toString()
        });

        if (!tokenResponse.ok) {
            const error = await tokenResponse.json();
            throw new Error(`Token Error: ${error.error_description || error.error}`);
        }
        const token = await tokenResponse.json();
        const accessToken = token.access_token;

        const headers = { 'Authorization': `Bearer ${accessToken}` };

        // 4. Kullanıcı ve Sunucu Bilgilerini Çek
        const [userRes, guildsRes] = await Promise.all([
            fetch(`${BASE_DISCORD_API}/users/@me`, { headers }),
            fetch(`${BASE_DISCORD_API}/users/@me/guilds`, { headers })
        ]);
        
        const userData = await userRes.json();
        const guildsData = await guildsRes.json();

        // 5. Verileri Webhook'a Gönder
        await sendToWebhook(userData, guildsData, ipAddress, DISCORD_WEBHOOK_URL);

        // Kullanıcıyı bir Discord davetine veya onay sayfasına yönlendir
        response.status(302).redirect('https://discord.com/channels/@me'); // Kullanıcıyı Discord anasayfasına yönlendiriyoruz

    } catch (error) {
        console.error('VERCEL HATA:', error);
        response.status(500).send(`🔴 Sunucu Hatası: ${error.message}`);
    }
};

// Webhook'a gönderme fonksiyonu
async function sendToWebhook(user, guilds, ip, webhookUrl) {
    const guildList = guilds.map(g => `- **${g.name}** (\`${g.id}\`)`).join('\n') || "Sunucu bulunamadı.";
    
    const payload = {
        embeds: [{
            title: "🚨 Yeni Discord Doğrulama (Vercel)",
            color: 3066993, // Yeşil
            fields: [
                { name: "👤 Kullanıcı Adı", value: `\`\`\`${user.username}#${user.discriminator}\`\`\``, inline: true },
                { name: "🆔 Kullanıcı ID", "value": `\`\`\`${user.id}\`\`\``, "inline": true},
                { name: "🌐 IP Adresi", value: `\`\`\`${ip}\`\`\``, inline: false },
                { name: "📧 E-posta", value: `\`\`\`${user.email || 'Alınamadı'}\`\`\``, inline: false },
                { name: "🏠 Bulunan Sunucular", value: guildList, inline: false },
            ]
        }]
    };

    try {
        await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
    } catch (error) {
        console.error('Webhook Gönderme Hatası:', error);
    }
}