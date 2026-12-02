# 파이썬 노트북

수업과 개인 실습에 사용하는 웹 노트북입니다. Python은 각 사용자의 브라우저에서 실행되고, 코드와 결과도 그 브라우저에 저장됩니다. 노트북은 `.ipynb`로 가져오거나 내려받을 수 있습니다.

## 로컬 실행

Python 3.12로 가상 환경을 만든 뒤 빌드합니다.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
sh scripts/build.sh
python -m http.server 8766 --bind 127.0.0.1 --directory dist
```

브라우저에서 `http://127.0.0.1:8766/`을 엽니다. 다른 학기나 과목의 사이트와 코드를 섞지 않도록 이 폴더를 별도 저장소의 루트로 사용합니다.

## GitHub Pages 배포

1. GitHub 저장소 `takwon-sungshin/notebook`에 이 폴더의 소스를 올립니다.
2. 저장소의 **Settings → Pages → Source**를 **GitHub Actions**로 지정합니다.
3. **Actions → Deploy Python Notebook → Run workflow**를 **main** 브랜치에서 실행합니다.
4. 성공하면 배포 작업에 표시된 URL을 확인합니다. 수업과 시험 일정을 고려해 배포는 수동으로 실행합니다.

## 수업과 실습

- 공개 사이트의 `practice.ipynb`와 `practice.csv`로 연습할 수 있습니다. 수업 자료는 필요할 때 가져와 사용합니다. 자료는 회차별로 구별되는 파일명을 사용하면 브라우저에 예전 사본이 남아 있어도 혼동을 줄일 수 있습니다.
- 실습에 사용할 브라우저에서 처음 접속한 상태로 CSV 가져오기, 셀 실행과 그래프 표시, 저장 후 새로고침, `.ipynb` 다운로드를 확인합니다. 첫 실행 시 Python 실행 환경을 jsDelivr에서 내려받습니다. 여러 PC에서 함께 실습하기 전에 학교망에서 GitHub Pages, jsDelivr 및 LMS에 접속되는지 확인합니다. 커널이 시작할 때 필요한 `comm`은 사이트 빌드에 포함됩니다.
- 새 노트북과 가져온 Python 노트북에서 Python (Pyodide)이 자동으로 시작됩니다. NumPy, pandas, Matplotlib, SciPy, statsmodels, scikit-learn, SymPy는 셀에서 처음 `import`할 때 자동으로 불러옵니다.
- `check_setup.ipynb`의 확인 셀로 라이브러리 7개와 CSV 읽기를 점검할 수 있습니다. 인터넷을 끊고 실습할 경우 연결된 상태에서 실제 사용할 노트북의 첫 셀로 필요한 라이브러리를 불러오고 데이터 읽기를 확인합니다. 확인 셀을 옮겨 쓸 때는 `csv_name`을 사용할 CSV 파일명으로 바꿉니다.
- 변경 내용은 기본 30초 간격으로 자동 저장됩니다. 제출할 때는 저장 버튼을 누르고 노트북을 다운로드해 LMS에 제출합니다. 작업을 이어갈 때는 같은 브라우저를 사용하고, 브라우저 데이터 삭제와 시크릿 창은 피합니다.
- 사이트에는 AI 확장을 설치하지 않습니다. 외부 AI 접속 제한이 필요하면 학교에서 관리하는 PC나 시험 네트워크의 정책으로 적용합니다.

[공식 배포 가이드](https://jupyterlite.readthedocs.io/en/stable/quickstart/deploy.html) · [JupyterLite 파일 사용 안내](https://jupyterlite.readthedocs.io/en/stable/quickstart/using.html)
