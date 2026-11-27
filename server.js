const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'prof2026';

// Diretório persistente para salvar as provas (monte o Volume do Easypanel em /app/data)
const DATA_DIR = path.join(__dirname, 'data');
const SUBMISSIONS_FILE = path.join(DATA_DIR, 'entregas.json');

// Gabarito protegido exclusivamente no servidor (nunca enviado ao navegador do aluno)
const MCQ_ANSWER_KEY = {
    Q1: 1, // B
    Q2: 2, // C
    Q3: 3, // D
    Q4: 1, // B
    Q5: 2, // C
    Q6: 1, // B
    Q7: 3, // D
    Q8: 2, // C
    Q9: 1, // B
    Q10: 2 // C
};

const SQL_SOLUTIONS = {
    Q1: `CREATE TABLE cursos (\n    id_curso      INT AUTO_INCREMENT PRIMARY KEY,\n    nome          VARCHAR(100) NOT NULL,\n    carga_horaria INT NOT NULL CHECK (carga_horaria > 0),\n    preco         DECIMAL(10, 2) NOT NULL CHECK (preco >= 0),\n    ativo         BOOLEAN DEFAULT TRUE\n);\n\nCREATE TABLE alunos (\n    id_aluno        INT AUTO_INCREMENT PRIMARY KEY,\n    nome            VARCHAR(100) NOT NULL,\n    email           VARCHAR(150) NOT NULL UNIQUE,\n    data_nascimento DATE NOT NULL,\n    data_cadastro   TIMESTAMP DEFAULT CURRENT_TIMESTAMP\n);\n\nCREATE TABLE matriculas (\n    id_matricula   INT AUTO_INCREMENT PRIMARY KEY,\n    id_aluno       INT NOT NULL,\n    id_curso       INT NOT NULL,\n    data_matricula DATE DEFAULT (CURRENT_DATE),\n    status         VARCHAR(20) NOT NULL DEFAULT 'Ativo',\n    CONSTRAINT fk_matriculas_aluno FOREIGN KEY (id_aluno) REFERENCES alunos (id_aluno) ON DELETE CASCADE,\n    CONSTRAINT fk_matriculas_curso FOREIGN KEY (id_curso) REFERENCES cursos (id_curso) ON DELETE RESTRICT,\n    CONSTRAINT ck_matriculas_status CHECK (status IN ('Ativo', 'Concluído', 'Cancelado'))\n);`,
    Q2: `INSERT INTO cursos (nome, carga_horaria, preco) VALUES\n    ('Banco de Dados MySQL',  40, 300.00),\n    ('Programação em Python', 60, 500.00),\n    ('Desenvolvimento Java',  80, 800.00);\n\nINSERT INTO alunos (nome, email, data_nascimento) VALUES\n    ('Ana Silva',   'ana.silva@example.com',   '2001-05-10'),\n    ('Bruno Souza', 'bruno.souza@example.com', '1999-08-22'),\n    ('Carla Lima',  'carla.lima@example.com',  '2002-11-03');\n\nINSERT INTO matriculas (id_aluno, id_curso) VALUES\n    (1, 1),\n    (1, 2),\n    (2, 3),\n    (3, 2);`,
    Q3: `UPDATE cursos SET preco = ROUND(preco * 1.10, 2) WHERE carga_horaria > 50;`,
    Q4: `SELECT a.nome AS nome_aluno, c.nome AS nome_curso, m.data_matricula, m.status FROM matriculas AS m JOIN alunos AS a ON a.id_aluno = m.id_aluno JOIN cursos AS c ON c.id_curso = m.id_curso ORDER BY a.nome, c.nome;`,
    Q5: `SELECT c.nome AS nome_curso, COUNT(DISTINCT m.id_aluno) AS quantidade_total_alunos, SUM(c.preco) AS soma_total_arrecadada FROM cursos AS c JOIN matriculas AS m ON m.id_curso = c.id_curso GROUP BY c.id_curso, c.nome HAVING COUNT(DISTINCT m.id_aluno) >= 1 ORDER BY c.nome;`,
    Q6: `SELECT DISTINCT a.nome, a.email FROM alunos AS a JOIN matriculas AS m ON m.id_aluno = a.id_aluno JOIN cursos AS c ON c.id_curso = m.id_curso WHERE c.preco > (SELECT AVG(preco) FROM cursos) ORDER BY a.nome, a.email;`,
    Q7: `CREATE VIEW vw_resumo_matriculas AS SELECT a.nome AS nome_aluno, c.nome AS nome_curso, m.data_matricula, m.status FROM matriculas AS m JOIN alunos AS a ON a.id_aluno = m.id_aluno JOIN cursos AS c ON c.id_curso = m.id_curso;`,
    Q8: `CREATE TABLE log_alteracao_precos (\n    id_log         INT AUTO_INCREMENT PRIMARY KEY,\n    id_curso       INT NOT NULL,\n    preco_antigo   DECIMAL(10, 2),\n    preco_novo     DECIMAL(10, 2),\n    data_alteracao TIMESTAMP DEFAULT CURRENT_TIMESTAMP\n);\n\nDELIMITER //\n\nCREATE TRIGGER trg_log_preco_curso\nAFTER UPDATE ON cursos\nFOR EACH ROW\nBEGIN\n    IF OLD.preco <> NEW.preco THEN\n        INSERT INTO log_alteracao_precos (id_curso, preco_antigo, preco_novo)\n        VALUES (NEW.id_curso, OLD.preco, NEW.preco);\n    END IF;\nEND //\n\nDELIMITER ;\n\nUPDATE cursos SET preco = 900.00 WHERE id_curso = 3;`,
    Q9: `CREATE USER 'usuario_consulta'@'localhost' IDENTIFIED BY 'Consulta_Tech2026!';\nCREATE USER 'usuario_financeiro'@'localhost' IDENTIFIED BY 'Financeiro_Tech2026!';\nGRANT SELECT ON tech_academy.vw_resumo_matriculas TO 'usuario_consulta'@'localhost';\nGRANT SELECT, UPDATE ON tech_academy.cursos TO 'usuario_financeiro'@'localhost';\nFLUSH PRIVILEGES;`,
    Q10: `SELECT * FROM vw_resumo_matriculas;`
};

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(SUBMISSIONS_FILE)) {
    fs.writeFileSync(SUBMISSIONS_FILE, JSON.stringify([], null, 2), 'utf8');
}

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ROTA PÚBLICA: CORRIGIR QUESTÃO ALTERNATIVA NO SERVIDOR (SEM EXPOR GABARITO NO FRONTEND)
app.post('/api/corrigir-alternativa', (req, res) => {
    const { questionId, selectedIndex } = req.body || {};
    if (!questionId || typeof selectedIndex !== 'number' || !(questionId in MCQ_ANSWER_KEY)) {
        return res.status(400).json({ ok: false, error: 'Parâmetros inválidos.' });
    }
    const isCorrect = MCQ_ANSWER_KEY[questionId] === selectedIndex;
    return res.json({ ok: true, correct: isCorrect });
});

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

// ROTAS PROTEGIDAS DO PROFESSOR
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
        return res.json({ ok: true, solutions: SQL_SOLUTIONS });
    }
    return res.status(401).json({ ok: false, error: 'Senha incorreta.' });
});

app.get('/api/entregas', requireTeacherAuth, (req, res) => {
    const submissions = readSubmissions();
    res.json({ ok: true, total: submissions.length, entregas: [...submissions].reverse() });
});

// ATUALIZAR NOTA PARCIAL / MANUAL DE UMA QUESTÃO PELO PROFESSOR
app.patch('/api/entregas/:id/avaliar', requireTeacherAuth, (req, res) => {
    const { id } = req.params;
    const { questionId, novaPontuacao, observacao } = req.body || {};
    const submissions = readSubmissions();
    const idx = submissions.findIndex(s => s.id === id);

    if (idx === -1) {
        return res.status(404).json({ ok: false, error: 'Entrega não encontrada.' });
    }

    const sub = submissions[idx];
    const q = (sub.questoes || []).find(item => item.id === questionId);
    if (!q) {
        return res.status(404).json({ ok: false, error: 'Questão não encontrada.' });
    }

    const pts = Math.max(0, Math.min(400, Number(novaPontuacao) || 0));
    q.pontuacao = pts;
    q.modalidade = `AVALIADO PELO PROFESSOR (${pts} pts)`;
    if (typeof observacao === 'string') {
        q.observacaoProfessor = observacao.trim();
    }

    const totalPts = (sub.questoes || []).reduce((acc, item) => acc + (Number(item.pontuacao) || 0), 0);
    sub.resumo.pontosTotais = `${totalPts} / 4000`;
    sub.resumo.notaProporcional10 = ((totalPts / 4000) * 10).toFixed(1).replace('.', ',');

    writeSubmissions(submissions);
    res.json({ ok: true, entrega: sub });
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