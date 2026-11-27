const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'prof2026';

// Diretório persistente para salvar as provas (monte o Volume do Easypanel em /app/data)
const DATA_DIR = path.join(__dirname, 'data');
const SUBMISSIONS_FILE = path.join(DATA_DIR, 'entregas.json');

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(SUBMISSIONS_FILE)) {
    fs.writeFileSync(SUBMISSIONS_FILE, JSON.stringify([], null, 2), 'utf8');
}

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function readSubmissions() {
    try {
        const raw = fs.readFileSync(SUBMISSIONS_FILE, 'utf8');
        return JSON.parse(raw);
    } catch (err) {
        console.error('Erro ao ler entregas.json:', err);
        return [];
    }
}

function writeSubmissions(list) {
    fs.writeFileSync(SUBMISSIONS_FILE, JSON.stringify(list, null, 2), 'utf8');
}

// ROTA PÚBLICA: RECEBER ENTREGA DE PROVA DO ALUNO
app.post('/api/entregas', (req, res) => {
    try {
        const payload = req.body;
        if (!payload || !payload.aluno || !payload.resumo) {
            return res.status(400).json({ ok: false, error: 'Dados da prova inválidos.' });
        }

        const submissions = readSubmissions();
        const record = {
            id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            recebidoEm: new Date().toISOString(),
            ...payload
        };

        submissions.push(record);
        writeSubmissions(submissions);

        return res.json({ ok: true, id: record.id });
    } catch (err) {
        console.error('Erro ao salvar entrega:', err);
        return res.status(500).json({ ok: false, error: 'Erro interno ao gravar a prova no servidor.' });
    }
});

// MIDDLEWARE DE AUTENTICAÇÃO DO PROFESSOR
function requireTeacherAuth(req, res, next) {
    const pass = req.headers['x-admin-password'] || req.query.password;
    if (pass !== ADMIN_PASSWORD) {
        return res.status(401).json({ ok: false, error: 'Senha de professor inválida.' });
    }
    next();
}

app.post('/api/admin/login', (req, res) => {
    const { password } = req.body || {};
    if (password === ADMIN_PASSWORD) {
        return res.json({ ok: true });
    }
    return res.status(401).json({ ok: false, error: 'Senha incorreta.' });
});

app.get('/api/entregas', requireTeacherAuth, (req, res) => {
    const submissions = readSubmissions();
    res.json({ ok: true, total: submissions.length, entregas: [...submissions].reverse() });
});

app.get('/api/entregas/csv', requireTeacherAuth, (req, res) => {
    const submissions = readSubmissions();
    const header = [
        'ID',
        'Data_Hora_Entrega',
        'Nome_Aluno',
        'Matricula_RA',
        'Pontos_Totais',
        'Nota_Ref_10',
        'Questoes_Pratica',
        'Questoes_Conceitual',
        'Dicas_Usadas',
        'Codigo_Verificacao'
    ].join(';');

    const rows = submissions.map(s => [
        s.id || '',
        `"${(s.dataHora || s.recebidoEm || '').replace(/"/g, '""')}"`,
        `"${(s.aluno?.nome || '').replace(/"/g, '""')}"`,
        `"${(s.aluno?.matricula || '').replace(/"/g, '""')}"`,
        `"${(s.resumo?.pontosTotais || '').replace(/"/g, '""')}"`,
        `"${(s.resumo?.notaProporcional10 || '').replace(/"/g, '""')}"`,
        s.resumo?.questoesViaPratica ?? 0,
        s.resumo?.questoesViaConceitual ?? 0,
        s.resumo?.dicasAtivadas ?? 0,
        `"${(s.codigoVerificacao || '').replace(/"/g, '""')}"`
    ].join(';'));

    const csvContent = '\uFEFF' + [header, ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="notas_prova_techacademy.csv"');
    res.send(csvContent);
});

app.delete('/api/entregas/:id', requireTeacherAuth, (req, res) => {
    const { id } = req.params;
    const submissions = readSubmissions();
    const filtered = submissions.filter(s => s.id !== id);
    writeSubmissions(filtered);
    res.json({ ok: true, remaining: filtered.length });
});

app.listen(PORT, () => {
    console.log(`Servidor TechAcademy rodando na porta ${PORT}`);
});