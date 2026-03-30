import os
import re

from fastapi import FastAPI, UploadFile, File, Depends, HTTPException, status
from typing import List, Dict, Any

from fastapi.middleware.cors import CORSMiddleware
from fastapi.security.api_key import APIKey, APIKeyHeader
from fastapi import Security
from starlette.status import HTTP_403_FORBIDDEN

from pydantic import BaseModel
import uvicorn

from concurrent.futures import ThreadPoolExecutor

from pathlib import Path
from io import BytesIO
import tempfile


import asyncio

from docling.datamodel.base_models import InputFormat
from docling.datamodel.pipeline_options import (
    PdfPipelineOptions,
    RapidOcrOptions,
    TableStructureOptions,
    AcceleratorOptions,
    AcceleratorDevice,
    TableFormerMode,
    PdfBackend,
)
from docling.document_converter import (
    DocumentConverter, 
    PdfFormatOption, 
    ExcelFormatOption, 
    WordFormatOption
)
from dotenv import load_dotenv

load_dotenv('.env', override=True)

ACCESS_KEY = os.getenv('X_API_KEY')
API_KEY_HEADER = APIKeyHeader(name="x-api-key", auto_error=True)

async def get_api_key(api_key_header: str = Security(API_KEY_HEADER)):
    if api_key_header == ACCESS_KEY:
        return api_key_header

    else:
        raise HTTPException(
            status_code=HTTP_403_FORBIDDEN, detail="Could not validate API KEY"
        )

"""FastAPI application module."""

app = FastAPI(
    title="AI Pricing & Policy API",
    description="API for TelkomAthon project",
    version="1.0.0"
)

executor = ThreadPoolExecutor(max_workers=4)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/", dependencies=[Depends(get_api_key)])
async def read_root():
    return {"message": "Welcome to TelkomAthon API"}

def get_suffix(file_name: str, content_type: str) -> str:
    suffix = Path(file_name).suffix
    if suffix:
        return suffix.lower()

    mime_map = {
        "application/pdf": ".pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
    }

    return mime_map.get(content_type, ".pdf") 

def process_file(file_name: str, content_type: str, file_bytes: bytes) -> Dict[str, Any]:
    pipeline_options = PdfPipelineOptions()
    pipeline_options.do_ocr = True
    pipeline_options.do_table_structure = True
    pipeline_options.table_structure_options = TableStructureOptions(
        do_cell_matching=False,
        mode=TableFormerMode.ACCURATE
    )

    pipeline_options.ocr_options = RapidOcrOptions(
        force_full_page_ocr=True,
    )

    pipeline_options.accelerator_options = AcceleratorOptions(
        num_threads=4,
        device=AcceleratorDevice.AUTO
    )

    extension = os.path.splitext(file_name)[1].lower()

    converter = DocumentConverter(
        format_options={
            InputFormat.PDF: PdfFormatOption(pipeline_options=pipeline_options),
            InputFormat.XLSX: ExcelFormatOption(pipeline_options=pipeline_options),
            #InputFormat.DOCX: WordFormatOption(pipeline_options=pipeline_options),
        }
    )

    suffix = get_suffix(file_name, content_type)

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(file_bytes)
        tmp_path = tmp.name

    document = converter.convert(tmp_path).document
    markdown = document.export_to_markdown()
    
    markdown = re.sub(r"<!--\s*image\s*-->", "", markdown, flags=re.IGNORECASE)
    
    Path(tmp_path).unlink(missing_ok=True)

    return {
        "file_name": file_name,
        "file_type": suffix,
        "markdown": markdown
    }


@app.post("/text-extractor", dependencies=[Depends(get_api_key)])
async def text_extractor(files: List[UploadFile] = File(...)) -> Dict[str, Any]:
    loop = asyncio.get_running_loop()
    tasks = []

    for file in files:
        content = await file.read()
        tasks.append(
            loop.run_in_executor(
                executor,
                process_file,
                file.filename,
                file.content_type,
                content
            )
        )

    results = await asyncio.gather(*tasks)

    return {
        "total_files": len(results),
        "results": results
    }

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)